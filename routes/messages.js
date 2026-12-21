import { Router } from "express";
import {MessagesController} from "../controllers/messages.js";
import {tokenisvalid, faMiddleware} from "../middlewares/cors.js"
import { authLimiter } from "../middlewares/rateLimiters.js";

export const messagesRouter=Router();

messagesRouter.post('/login', authLimiter, MessagesController.login);

messagesRouter.post('/register',authLimiter, MessagesController.register);

messagesRouter.post('/reset',authLimiter, MessagesController.getResetLink)

messagesRouter.post('/resetpassword', authLimiter, MessagesController.resetPassword)

messagesRouter.post('/verifyfa', faMiddleware, MessagesController.verify2FA)

messagesRouter.use(tokenisvalid);

messagesRouter.get('/', MessagesController.getALL);

messagesRouter.post('/', MessagesController.createMessage);

messagesRouter.post('/logout', MessagesController.logout);

messagesRouter.get('/agenda', MessagesController.getAgenda);

messagesRouter.post('/agenda', MessagesController.createAgenda);

messagesRouter.post('/block', MessagesController.block);

messagesRouter.post('/unblock', MessagesController.unblock);

messagesRouter.get('/blocked', MessagesController.getBlocked);

messagesRouter.patch('/', MessagesController.editMessage)

messagesRouter.delete('/', MessagesController.delteMessage)

messagesRouter.patch('/account', MessagesController.changeAccountDetails)

messagesRouter.get('/account', MessagesController.getAccountDetails)

messagesRouter.get('/enable2fa', MessagesController.enable2fa)

messagesRouter.delete('/delete2fa', MessagesController.delete2fa)