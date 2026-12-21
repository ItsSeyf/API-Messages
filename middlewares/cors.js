import cors from 'cors'
import jwt from 'jsonwebtoken';
export const acceptedOrigins=[
    'http://192.168.31.182:5173',
    'http://localhost:5173',
    'https://chat.sofisticcode.com',
    'https://frontend-messages.onrender.com'
]

export const corsMiddleware=({accepted_origins= acceptedOrigins}={})=>cors({
    origin :(origin, callback)=>{
        if(accepted_origins.includes(origin)){
        return callback(null, true)
        }
        if(!origin){ return callback(null, true)}
        return callback(new Error('Origin not allowed by CORS'))
    },
    credentials: true
})

export const faMiddleware=(req,res,next)=>{
    const token = req.cookies?.access_token;
    if(!token){
        console.log('no hay token')
        return res.status(401).json({error: 'Token required'})
    }
    try{
        const user=jwt.verify(token, process.env.SECRET_KEY);
        req.user=user;
        return next();
    }catch(e){
        console.log(e)
        res.clearCookie('access_token')
        return res.status(401).json({error: 'Invalid token'})
    }
}

export const tokenisvalid=(req, res, next)=>{
    const token = req.cookies?.access_token;
    if(!token){
        return res.status(401).json({error: 'Token required'})
    }
    try{
        const user=jwt.verify(token, process.env.SECRET_KEY);
        if(user?.fa===true){
            return res.status(401).json({error: '2FA required'})
        }
        req.user=user;
        return next();
    }catch{
        res.clearCookie('access_token')
        return res.status(401).json({error: 'Invalid token'})
    }
}