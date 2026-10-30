import { Router } from 'express';
import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import RegistrationRequest from '../models/RegistrationRequest.js';
import { requireAuth, allowRoles } from '../middleware/auth.js';
import { recordAudit } from '../services/audit.service.js';
import { isStrongPassword, roleCapacityMessage } from '../utils/account-policy.js';

const router = Router();
router.use(requireAuth, allowRoles('Admin'));
const safeFields = 'name email role department active createdAt';
const validRoles = ['Admin', 'HOD', 'Teacher', 'Student'];

async function checkRoleCapacity(role, excludeId = null) {
  if (role === 'Admin') {
    const filter = { role: 'Admin' };
    if (excludeId) filter._id = { $ne: excludeId };
    const message = roleCapacityMessage(role, { adminCount: await User.countDocuments(filter) });
    if (message) return message;
  }
  if (role === 'HOD') {
    const filter = { role: 'HOD' };
    if (excludeId) filter._id = { $ne: excludeId };
    const message = roleCapacityMessage(role, { hodCount: await User.countDocuments(filter) });
    if (message) return message;
  }
  return null;
}

router.get('/', async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.role && validRoles.includes(req.query.role)) filter.role = req.query.role;
    if (req.query.active !== undefined) filter.active = req.query.active === 'true';
    const items = await User.find(filter).select(safeFields).sort({ role: 1, name: 1 }).limit(500).lean();
    res.json({ items, total: items.length });
  } catch (e) { next(e); }
});

router.post('/', async (req, res, next) => {
  try {
    const name = String(req.body.name || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const role = String(req.body.role || '');
    const department = String(req.body.department || '').trim();
    if (name.length < 2 || name.length > 120) return res.status(400).json({ message: 'Name must contain 2–120 characters.' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return res.status(400).json({ message: 'Enter a valid email address.' });
    if (!validRoles.includes(role)) return res.status(400).json({ message: 'Select a valid role.' });
    if (!isStrongPassword(password)) return res.status(400).json({ message: 'Password must be 10–128 characters and include uppercase, lowercase, a number and a symbol.' });
    if (await User.exists({ email })) return res.status(409).json({ message: 'An account with this email already exists.' });
    if (await RegistrationRequest.exists({ email, status: 'Pending' })) return res.status(409).json({ message: 'A registration request for this email is already pending.' });
    const capacityError = await checkRoleCapacity(role);
    if (capacityError) return res.status(409).json({ message: capacityError });
    const user = await User.create({ name, email, passwordHash: await bcrypt.hash(password, 12), role, department, active: true });
    await recordAudit({ actorId: req.user._id, action: 'USER_CREATED', resourceType: 'User', resourceId: user._id, after: { name, email, role, department } }, req);
    res.status(201).json({ message: `${role} account created successfully.`, user: await User.findById(user._id).select(safeFields).lean() });
  } catch (e) { if (e.code === 11000) return res.status(409).json({ message: e.keyPattern?.role ? 'Only one HOD account is allowed.' : 'An account with this email already exists.' }); next(e); }
});

router.get('/registration-requests', async (_req, res, next) => {
  try {
    const items = await RegistrationRequest.find({ status: 'Pending' }).select('-passwordHash').sort({ createdAt: 1 }).lean();
    res.json({ items, total: items.length });
  } catch (e) { next(e); }
});

router.post('/registration-requests/:id/approve', async (req, res, next) => {
  try {
    const request = await RegistrationRequest.findOne({ _id: req.params.id, status: 'Pending' }).select('+passwordHash');
    if (!request) return res.status(404).json({ message: 'Pending registration request not found.' });
    if (await User.exists({ email: request.email })) return res.status(409).json({ message: 'An account with this email already exists.' });
    const capacityError = await checkRoleCapacity(request.role);
    if (capacityError) return res.status(409).json({ message: capacityError });
    const user = await User.create({ name: request.name, email: request.email, passwordHash: request.passwordHash, role: request.role, department: request.department, active: true });
    request.status = 'Approved'; request.reviewedBy = req.user._id; request.reviewedAt = new Date(); request.reviewNote = String(req.body.note || '').trim().slice(0, 500); await request.save();
    await recordAudit({ actorId: req.user._id, action: 'REGISTRATION_APPROVED', resourceType: 'User', resourceId: user._id, after: { email: user.email, role: user.role } }, req);
    res.status(201).json({ message: 'Request approved and account created.', user: await User.findById(user._id).select(safeFields).lean() });
  } catch (e) { if (e.code === 11000) return res.status(409).json({ message: e.keyPattern?.role ? 'Only one HOD account is allowed.' : 'An account with this email already exists.' }); next(e); }
});

router.post('/registration-requests/:id/reject', async (req, res, next) => {
  try {
    const request = await RegistrationRequest.findOne({ _id: req.params.id, status: 'Pending' });
    if (!request) return res.status(404).json({ message: 'Pending registration request not found.' });
    request.status = 'Rejected'; request.reviewedBy = req.user._id; request.reviewedAt = new Date(); request.reviewNote = String(req.body.note || 'Rejected by administrator').trim().slice(0, 500);
    await request.save();
    await recordAudit({ actorId: req.user._id, action: 'REGISTRATION_REJECTED', resourceType: 'RegistrationRequest', resourceId: request._id, after: { email: request.email, role: request.role } }, req);
    res.json({ message: 'Registration request rejected.' });
  } catch (e) { next(e); }
});

router.patch('/:id/status', async (req, res, next) => {
  try {
    const active = req.body.active;
    if (typeof active !== 'boolean') return res.status(400).json({ message: 'Active must be true or false.' });
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: 'User not found.' });
    if (String(user._id) === String(req.user._id) && !active) return res.status(400).json({ message: 'You cannot deactivate your own account.' });
    if (user.role === 'Admin' && active === false && await User.countDocuments({ role: 'Admin', active: true }) <= 1) return res.status(409).json({ message: 'At least one active Admin must remain.' });
    user.active = active; await user.save();
    await recordAudit({ actorId: req.user._id, action: active ? 'USER_ACTIVATED' : 'USER_DEACTIVATED', resourceType: 'User', resourceId: user._id, after: { active } }, req);
    res.json({ message: active ? 'Account activated.' : 'Account deactivated.', user: await User.findById(user._id).select(safeFields).lean() });
  } catch (e) { next(e); }
});

export default router;
