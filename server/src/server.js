import 'dotenv/config';import app from './app.js';import mongoose from 'mongoose';
const port=process.env.PORT||5001;
if(process.env.NODE_ENV==='production' && (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)){console.error('JWT_SECRET must be configured with at least 32 characters in production.');process.exit(1)}
try{await mongoose.connect(process.env.MONGODB_URI||'mongodb://127.0.0.1:27017/campusexam');console.log('MongoDB connected');app.listen(port,()=>console.log(`CampusExam API listening on http://localhost:${port}`));}catch(err){console.error('Unable to connect to MongoDB:',err.message);process.exit(1)}
