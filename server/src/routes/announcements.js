import { Router } from "express";
import Announcement from "../models/Announcement.js";
import { requireAuth, allowRoles } from "../middleware/auth.js";
const router=Router();router.use(requireAuth);
router.get("/",async(req,res,next)=>{try{const now=new Date();const items=await Announcement.find({publishedAt:{$lte:now},audience:req.user.role,$or:[{expiresAt:null},{expiresAt:{$gt:now}}]}).sort({priority:-1,publishedAt:-1}).limit(100).lean();res.json(items)}catch(e){next(e)}});
router.post("/",allowRoles("Admin"),async(req,res,next)=>{try{const {title,body,audience=[],priority="Normal",expiresAt,publishNow=false}=req.body;if(!title?.trim()||!body?.trim()||!audience.length)return res.status(400).json({message:"Title, body and at least one audience role are required"});const item=await Announcement.create({title,body,audience,priority,expiresAt:expiresAt||null,publishedAt:publishNow?new Date():null,createdBy:req.user._id});res.status(201).json(item)}catch(e){next(e)}});
router.patch("/:id/publish",allowRoles("Admin"),async(req,res,next)=>{try{const item=await Announcement.findByIdAndUpdate(req.params.id,{$set:{publishedAt:new Date()}},{new:true});if(!item)return res.status(404).json({message:"Announcement not found"});res.json(item)}catch(e){next(e)}});
export default router;
