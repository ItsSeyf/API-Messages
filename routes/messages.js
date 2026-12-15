import { Router } from "express";
import {MessagesController} from "../controllers/messages.js";
import {tokenisvalid, faMiddleware} from "../middlewares/cors.js"
import { MessagesModel } from "../models/messages.js";
import { authLimiter } from "../middlewares/rateLimiters.js";

export const messagesRouter=Router();

messagesRouter.post('/login', authLimiter, MessagesController.login);

messagesRouter.post('/register',authLimiter, MessagesController.register);

messagesRouter.get('/reset',authLimiter, MessagesModel.getResetlink)

messagesRouter.post('/reset', authLimiter, MessagesModel.resetpassword)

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

messagesRouter.post('/enable2fa', MessagesController.enable2fa)