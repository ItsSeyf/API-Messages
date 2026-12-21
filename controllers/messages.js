import { MessagesModel } from '../models/messages.js'

export class MessagesController {
    static async getALL(req, res) {
        const { username } = req.user;
        const { receiver } = req.query;
        if (!receiver) {
            return res.status(400).json({ messsage: 'The information is incomplete' })
        }
        const messages = await MessagesModel.getALL({ input: { username, receiver } })
        if (messages !== null) {
            const io = req.app.get('io');
            io.to(`user:${receiver}`).emit('message:viewed')
        }
        res.status(200).json(messages)
    }
    static async createMessage(req, res) {
        const { username } = req.user;
        const message = await MessagesModel.create({ input: { username, data: req.body } })
        if (!message) {
            return res.status(404).json({ error: 'Message not created' })
        }
        res.status(201).json(message)
    }
    static async login(req, res) {
        const { username, password } = req.body;
        const result = await MessagesModel.login({ input: { username, password } })
        if(result === 0){
            return res.status(403).json({ message: 'Login blocked' })
        }
        if(result === null) return res.status(404).json({ error: 'Username or password is incorrect' })
        const {token,fa}= result
        if (token && fa === false) {
            return res.cookie('access_token', token, {
                httpOnly: true,
                secure: process.env.NODE_ENV === 'production',
                sameSite: 'lax',
                path: '/',
                maxAge: 1000 * 60 * 60 * 2
            })
                .status(200).json({ message: fa })
        }
        if (token && fa === true) {
            return res.cookie('access_token', token, {
                httpOnly: true,
                secure: process.env.NODE_ENV === 'production',
                sameSite: 'lax',
                path: '/',
                maxAge: 1000 * 60 * 2
            })
                .status(200).json({ message: true })
        }
    }
    static async verify2FA(req, res) {
        const { username } = req.user;
        const { token } = req.body;
        const result = await MessagesModel.verify2FA({ input: { username, data: {token} } })
        if (result === null) {
            console.log('hola4')
            return res.status(401).json({ error: 'Invalid code' })
        }
        if(req.user?.fa===true){
            return res.cookie('access_token', result, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            path: '/',
            maxAge: 1000 * 60 * 60 * 2
        })
            .status(200).json({ message: '2FA verified' })
        }
        return res.status(200).json({message: '2FA Enabled'})
    }
    static async register(req, res) {
        const { username, name, password, email } = req.body
        const user = await MessagesModel.register({ input: { username, name, password, email } })
        if (!user) {
            return res.status(404).json({ error: 'User not created' })
        }
        return res.status(201).cookie('access_token', user.token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'strict',
            maxAge: 1000 * 60 * 60 * 2
        }).json({ message: 'Success' })
    }
    static async logout(req, res) {
        res.clearCookie('access_token').json({ message: 'Logout successful' })
    }
    static async createAgenda(req, res) {
        const { username } = req.user;
        const { receiver } = req.body;
        if (!receiver) {
            return res.status(400).json({ messsage: 'The information is incomplete' })
        }
        const result = await MessagesModel.createAgenda({ input: { username, receiver } })
        if (result === null) {
            return res.status(404).json({ error: 'User not added to agenda' })
        }
        const io = req.app.get('io');
        io.to(`user:${receiver}`).emit('agenda', result)
        return res.status(200).json(result)
    }

    static async getAgenda(req, res) {
        const { username } = req.user;
        const result = await MessagesModel.getAgenda({ username })
        if (result === null) {
            res.status(500).json({ message: 'Server error' })
        }
        return res.status(200).json(result)
    }

    static async block(req, res) {
        const { username } = req.user;
        const { blocked } = req.body;
        if (!blocked) {
            return res.status(400).json({ messsage: 'The information is incomplete' })
        }
        const result = await MessagesModel.block({ input: { username, blocked } });
        if (result === null) {
            return res.status(500).json({ error: 'User not blocked' })
        }
        const io = req.app.get('io');
        io.to(`user:${blocked}`).emit('agenda:deleted', username)
        return res.status(200).json({ message: 'User blocked successfully' })
    }
    static async unblock(req, res) {
        const { username } = req.user;
        const { blocked } = req.body;
        if (!blocked) {
            return res.status(400).json({ messsage: 'The information is incomplete' })
        }
        const result = await MessagesModel.unlockUser({ input: { username, blocked } });
        if (result === null) {
            return res.status(500).json({ error: 'User not unblocked' })
        }
        return res.status(200).json({ message: 'User unblocked successfully' })
    }
    static async getBlocked(req, res) {
        const { username } = req.user;
        const result = await MessagesModel.getBlockedUsers({ username });
        if (result === null) {
            return res.status(500).json({ message: 'Server Error' })
        }
        return res.status(200).json(result)
    }
    static async editMessage(req, res) {
        const { username } = req.user;
        const { id, messages, receiver } = req.body;
        const result = await MessagesModel.editMessage({ input: { username, id, messages } })
        if (result === null) {
            return res.status(500).json({ message: 'Message not edited' })
        }
        const io = req.app.get('io');
        io.to(`user:${receiver}`).emit('message:edited', { id, messages })
        return res.status(200).json({ message: 'Message edited' })
    }
    static async delteMessage(req, res) {
        const { username } = req.user;
        const { id, receiver } = req.body;
        const result = await MessagesModel.deleteMessage({ input: { username, id } })
        if (result === null) {
            return res.status(500).json({ message: 'Message not deleted' })
        }
        const io = req.app.get('io');
        io.to(`user:${receiver}`).emit('message:deleted', { id })
        return res.status(200).json({ message: 'Message deleted' })
    }

    static async getResetLink(req, res) {
        const { username } = req.body
        if (!username) {
            return res.status(404).json({ messsage: 'User not found' })
        }
        const result = await MessagesModel.getResetlink({ username });
        if (result === null) {
            return res.status(500).json({ message: 'Error sending email' })
        }
        return res.status(200).json({ message: 'Email sent' });
    }
    static async resetPassword(req, res) {
        const { password } = req.body
        const { token } = req.query;
        if (!token) {
            return res.status(400).json({ messsage: 'The information is incomplete' })
        }
        if (!password) {
            return res.status(400).json({ messsage: 'The information is incomplete' })
        }
        const result = await MessagesModel.resetpassword({ input: { token, password } })
        if (result === null) {
            return res.status(500).json({ message: 'Error reseting the password' })
        }
        return res.status(200).json({ message: 'Password was reset' })
    }
    static async changeAccountDetails(req, res) {
        const { username } = req.user;
        const result = await MessagesModel.changeAccountDetails({ input: { username, data: req.body } })
        if (result === null) {
            return res.status(500).json({ message: 'Error changing the account details' })
        }
        return res.status(200).json({ message: 'Account details updated' })
    }
    static async getAccountDetails(req, res) {
        const { username } = req.user;
        const result = await MessagesModel.getAccountDetails({ username })
        if (result === null) {
            return res.status(404).json({ message: 'Error getting the details' })
        }
        return res.status(200).json(result)
    }
    static async enable2fa(req, res){
        const {username} = req.user;
        const result = await MessagesModel.enable2fa({username })
        if(result=== null){
            return res.status(500).json({message: 'Error enabling 2FA. Try again later'})
        }
        return res.status(200).json(result)
    }
    static async delete2fa(req, res){
        const {username}=req.user;
        const result = await MessagesModel.delete2FA({username})
        if(result ===null){
            return res.status(500).json({message: 'Error deleting your 2FA'})
        }
        return res.status(200).json({message: 'ok'})
    }
}