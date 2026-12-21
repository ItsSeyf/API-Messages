import { createClient } from "@libsql/client"
import { connection } from '../config/config.js'
import crypto from 'node:crypto'
import bcrypt from 'bcrypt'
import jwt from 'jsonwebtoken';
import { Resend } from 'resend';
import { generateSecret, generateURI, verify } from 'otplib'
import QRCode from 'qrcode'

const queue = 'MessageQueue';
const { channel } = await connection(queue);

const db = createClient({
    url: process.env.DB_URL,
    authToken: process.env.DB_TOKEN
})

const usernamevalid = (username) => {
        if (typeof username !== "string") return false;
        return /^\w{2,20}$/.test(username);
    }

const createtoken = (input) => {
    if(input.username === null || input.id === null || input.username === undefined || input.id === undefined || input.fa===undefined || input.fa===null) return null;
    if (input.fa === 0) {
        return jwt.sign(
            { id: input.id, username: input.username },
            process.env.SECRET_KEY,
            { expiresIn: '24h' });
    }
    return jwt.sign(
        { id: input.id, username: input.username, fa: true },
        process.env.SECRET_KEY,
        { expiresIn: '5m' });
}

const hours = (fecha1, fecha2) => {
    const milliseconds = 86400000

    const diff = new Date(fecha2) - new Date(fecha1);

    return diff >= milliseconds;
}

await db.execute('Create table if not exists users ( id integer primary key autoincrement,username Varchar(100), name varchar(50), password text, email text, login_failed integer default 0, login_date text, resets integer default 0, resets_date text, fa integer default 0,secret text, constraint I_username unique (username), constraint I_email unique (email))')

await db.execute('Create unique index if not exists I_username on users(username)')

await db.execute(
    'Create table if not exists messages ( id integer primary key autoincrement,sender Varchar(100), receiver varchar(100), messages text, created_at text, edited integer default 0, viewed integer default 0, constraint fk_sender foreign key (sender) references users(username), constraint fk_receiver foreign key (receiver) references users(username))')

await db.execute(
    'Create table if not exists blocked ( id integer primary key autoincrement, username varchar(100), blocked_user varchar(100), constraint fk_blocked foreign key (username) references users(username), constraint fk_blockedU foreign key (blocked_user) references users(username))')

await db.execute(
    'Create table if not exists agenda ( id integer primary key autoincrement, username varchar(100), person varchar(100), constraint fk_agenda foreign key(username) references users(username), constraint fk_agendaP foreign key(person) references users(username))')

export class MessagesModel {
    static async getALL({ input }) {
        try {
            if (input.username && input.receiver) {
                await db.execute({
                    sql: 'update messages set viewed = 1 where sender=:username and viewed = 0 and receiver = :receiver',
                    args: { username: input.username, receiver: input.receiver }
                })
                const result = await db.execute({
                    sql: 'select messages.id, messages.sender, messages.receiver, messages.messages, messages.created_at, messages.edited, messages.viewed from messages where (messages.sender = :username and messages.receiver = :receiver) or (messages.sender = :receiver and messages.receiver = :username) order by messages.created_at asc',
                    args: { username: input.username, receiver: input.receiver }
                })
                return result.rows.length > 0 ? result.rows : null
            }
            return null;
        } catch (e) {
            console.error(e)
            return null;
        }
    }
    static async create({ input }) {
        const { username } = input;
        const { receiver, messages, created_at } = input.data
        try {
            if(messages.length>=700) return null;
            const isblocked = await db.execute({
                sql: 'select * from blocked where (username = :sender and blocked_user = :receiver) or (username = :receiver and blocked_user = :sender)',
                args: { sender: username, receiver }
            })
            if (isblocked.rows.length > 0) {
                return null;
            }
            const isUserExists = await db.execute({
                sql: 'select * from users where username = :username',
                args: { username: receiver }
            })
            if (isUserExists.rows.length === 0) {
                return null;
            }
            const result = await db.execute({
                sql: 'insert into messages(sender, receiver, messages, created_at) values(:sender, :receiver, :msg, :created_at)',
                args: {
                    sender: username,
                    receiver,
                    msg: messages,
                    created_at
                }
            })
            if (result === undefined || result === null || result.rowsAffected === 0) {
                return null;
            }
            const id= Number(result.lastInsertRowid)
            channel.sendToQueue(queue, Buffer.from(JSON.stringify({id, sender:username, receiver,messages, created_at, viewed: 0})), {
                persistent: true,
            });
            return {id, sender: username, receiver,messages, created_at, viewed: 0};
        } catch (e) {
            console.error(e)
        }
    }
    static async getAgenda({ username }) {
        try {
            const result = await db.execute({
                sql: 'select users.username, users.name from agenda, users where agenda.username = :username and agenda.person = users.username',
                args: { username }
            })
            return result.rows.length > 0 ? result.rows : []
        } catch (e) {
            console.error(e)
            return null;
        }
    }
    static async createAgenda({ input }) {
        const { username, receiver } = input
        try {
            if (username === receiver) {
                return null;
            }
            const isblocked = await db.execute({
                sql: 'select * from blocked where (username = :username and blocked_user = :receiver) or (username = :receiver and blocked_user = :username)',
                args: { username, receiver }
            })
            const isUserExists = await db.execute({
                sql: 'select * from users where username = :receiver',
                args: { receiver }
            })
            if (isblocked.rows.length > 0 || isUserExists.rows.length === 0) {
                return null;
            }
            const result = await db.execute({
                sql: 'insert into agenda (username, person) values( :username, :person), (:person, :username)',
                args: { username, person: receiver }
            })
            const person = await db.execute({
                sql: 'select username, name from users where username = :person',
                args: { person: receiver }
            })
            return result.rowsAffected > 0 ? person.rows[0] : null;
        } catch (e) {
            console.error(e);
            return null;
        }
    }
    static async login({ input }) {
        const { username, password } = input
        try {
            const result = await db.execute({
                sql: 'select login_failed, fa from users where username = :username',
                args: { username }
            })
            if (result.rows[0].login_failed > 4) {
                const date = new Date();
                await db.execute({
                    sql: 'update users set login_date = :date where username = :username',
                    agrs: { date, username }
                })
                return 0;
            }
            if (result.rows[0].login_date !== undefined && result.rows[0].login_date !== null) {
                const now = new Date();
                const before = new Date(result.rows[0].login_date);
                if (hours(before, now) === false) {
                    return 0;
                } else {
                    const result = await db.execute({
                        sql: 'update users set login_failed = 0, login_date=null where username = :username',
                        agrs: { username }
                    })
                    if (result.rowsAffected === 0) {
                        return null;
                    }
                }
            }
            const usuario = await db.execute({
                sql: 'select id, username, password, name from users where username = :username',
                args: { username }
            })
            const userpassword = usuario.rows[0].password
            const valid = await bcrypt.compare(password, userpassword)
            if (!valid) {
                await db.execute({
                    sql: 'update users set login_failed = login_failed + 1 where username = :username',
                    args: { username }
                })
                return null;
            }
            const createdtoken = createtoken({ username: usuario.rows[0].username, id: usuario.rows[0].id, fa: result.rows[0].fa });
            return { token: createdtoken, fa: result.rows[0].fa === 1 ? true : false };
        } catch (e) {
            console.error(e)
            return null;
        }
    }
    static async block({ input }) {
        const { username, blocked } = input
        try {
            const result = await db.execute({
                sql: 'insert into blocked (username, blocked_user) values(:username , :blocked)',
                args: { username, blocked }
            })
            const deleteFromAgenda = await db.execute({
                sql: 'delete from agenda where (username = :username and person = :blocked) or (username = :blocked and person = :username)',
                args: { username, blocked }
            })
            if (result.rowsAffected === 0 || !result || deleteFromAgenda.rowsAffected === 0 || !deleteFromAgenda) {
                return null;
            }
            return 'ok';
        } catch (e) {
            console.error(e);
            return null;
        }
    }
    static async register({ input }) {
        const { username, password, name, email } = input
        const hashedpassword = await bcrypt.hash(password, 10)
        try {
            if(!usernamevalid(username)) return null;
            const usuario = await db.execute({
                sql: 'select username,email, password from users where username = :username or email =:email',
                args: { username, email }
            })
            if (usuario.rows.length > 0) {
                return null
            }
            const result = await db.execute({
                sql: 'insert into users(username, password, name, email) values(:username, :password, :name, :email)',
                args: {
                    username,
                    password: hashedpassword,
                    name,
                    email
                }
            })
            if (result === undefined || result === null || result.rowsAffected === 0) {
                return null;
            }
            const user = await db.execute({
                sql: 'select id, username, password from users where username = :username',
                args: { username: username }
            })
            const createdtoken = createtoken({ username: user.rows[0].username, id: user.rows[0].id, fa: 0 });
            result.token = createdtoken;
            if(createdtoken=== null || createdtoken===undefined){
                return null;
            }
            return result;
        } catch (e) {
            console.error(e)
            return null;
        }
    }
    static async unlockUser({ input }) {
        const { blocked, username } = input;
        try {
            const result = await db.execute({
                sql: 'delete from blocked where blocked_user = :blocked and username = :username',
                args: { blocked, username }
            })
            return result ? 'ok' : null;
        } catch (e) {
            console.error(e)
            return null;
        }
    }
    static async getBlockedUsers({ username }) {
        try {
            const result = await db.execute({
                sql: 'select users.username, users.name from blocked, users where blocked.username = :username and blocked.blocked_user = users.username',
                args: { username }
            })
            return result.rows;
        } catch (e) {
            console.error(e)
            return null;
        }
    }
    static async editMessage({ input }) {
        const { id, messages, username } = input;
        try {
            const result = await db.execute({
                sql: 'select id, edited from messages where id = :id and sender = :username',
                args: { username, id }
            })
            if (result === null || result === undefined || result.rows.length === 0) {
                return null;
            }
            const update = await db.execute({
                sql: 'update messages set messages = :messages, edited = 1 where id = :id and sender = :username',
                args: { messages, id, username }
            })
            if (!update || update.rowsAffected === 0) {
                return null;
            }
            return 'ok';
        } catch (e) {
            console.error(e)
            return null;
        }
    }
    static async deleteMessage({ input }) {
        try {
            const { username, id } = input;

            const result = await db.execute({
                sql: 'select id from messages where sender = :username and id=:id',
                args: { username, id: id }
            })
            if (result.rows.length === 0) {
                return null;
            }
            const remove = await db.execute({
                sql: 'delete from messages where id = :id',
                args: { id }
            })
            if (!remove || remove.rowsAffected === 0) {
                return null;
            }
            return 'ok'
        } catch (e) {
            console.error(e);
            return null;
        }
    }
    static async getResetlink({ username }) {
        try {
            const result = await db.execute({
                sql: 'select id, email, resets, resets_date from users where username = :username',
                args: { username }
            })
            if (result.rows[0].resets_date) {
                const before = new Date(result.rows[0].resets_date)
                const now = new Date();
                if (hours(before, now) === false) {
                    return null
                } else {
                    const result = await db.execute({
                        sql: 'update users set resets = 0, resets_date = null where username = :username',
                        args: { username }
                    })
                    if (result.rowsAffected === 0) {
                        return null;
                    }
                }
            }
            if (result.rows.length === 0 || !result.rows[0].email) {
                return null;
            }
            if (result.rows[0].resets > 2) {
                const date = new Date();
                await db.execute({
                    sql: 'update users set resets_date = :date where username =:username',
                    args: { username, date }
                })
                return null;
            }
            const update = await db.execute({
                sql: 'update users set resets = resets +1 where username = :username',
                args: { username}
            })
            if (update.rowsAffected === 0) return null;
            const token = jwt.sign({
                id: result.rows[0].id,
                type: "password_reset"
            }, process.env.SECRET_RESET, {
                expiresIn: '15m'
            }
            )
            const resend = new Resend(process.env.URL_RESEND)
            const { data, error } = resend.emails.send({
                from: 'PasswordReset <TSTChat@resend.dev>',
                to: result.rows[0].email,
                subject: 'Password Reset',
                html: `<a href=${process.env.URL_RESET}?token=${token}><strong>Click on this to reset your password!</strong>!</a> </br> <p><strong> This link is available for only 15 minutes</strong></p> `
            })
            if (error) {
                await db.execute({
                    sql: 'update users set resets = resets -1 where username = :username',
                    args: { username }
                })
                console.error(error);
                return null;
            }
            console.log({data});
            return 1;
        } catch (e) {
            console.error(e);
            return null;
        }
    }
    static async resetpassword({ input }) {
        const { token, password } = input;
        try {
            const data = jwt.verify(token, process.env.SECRET_RESET)
            console.log(data)
            const { id } = data;
            const clear = await db.execute({
                sql: 'update users set login_failed=0 where id=:id',
                args: { id }
            })
            if (clear.rowsAffected === 0) {
                return null;
            }
            const hashedpassword = await bcrypt.hash(password, 10)
            const result = await db.execute({
                sql: 'update users set password= :hashedpassword where id = :id',
                args: { hashedpassword, id }
            })
            if (!result || result.rowsAffected === 0) {
                return null;
            }
            return 1;
        } catch (e) {
            console.error(e);
            return null;
        }
    }
    static async changeAccountDetails({ input }) {
        try {
            const { username } = input;
            const { name, email, newPassword } = input.data;
            const user = await db.execute({
                sql: 'select username, name, email from users where username = :username',
                args: { username }
            })
            if (user.rows.length === 0) {
                return null;
            }
            if (!email && !name) {
                return null;
            }
            if (newPassword !== undefined && newPassword !== null && newPassword !== '') {
                const hashedpassword = await bcrypt.hash(newPassword, 10);
                const result = await db.execute({
                    sql: 'update users set name = :name, email = :email, password = :hashedpassword where username = :username',
                    args: { name, email, hashedpassword, username }
                })
                console.log(result)
                if (result.rowsAffected === 0) {
                    return null;
                }
                return 1;
            }
            if (user.rows[0].name === name && user.rows[0].email === email) {
                return null;
            }
            const result = await db.execute({
                sql: 'update users set name = :name, email = :email where username = :username',
                args: { name, email, username }
            })
            if (result.rowsAffected === 0) {
                return null;
            }
            return 1;
        } catch (e) {
            console.error(e);
            return null;
        }
    }
    static async getAccountDetails({ username }) {
        try {
            const result = await db.execute({
                sql: 'select username, name, email, fa from users where username = :username',
                args: { username }
            })
            if (result.rows.length === 0) {
                return null;
            }
            return result.rows[0];
        } catch (e) {
            console.error(e);
            return null;
        }
    }
    static async enable2fa({ username }) {
        try {
            const user = await db.execute({
                sql: 'select fa, secret from users where username =:username',
                args: { username }
            })
            if (user.rows.length === 0) {
                return null;
            }
            if(user.rows[0].fa===1) return null;
            const secret = generateSecret();
            const uri = generateURI({ secret, label: username, issuer: 'TSTChat' });
            const qrCode = await QRCode.toDataURL(uri);
            const iv = crypto.randomBytes(12);
            const cipher = crypto.createCipheriv('aes-256-gcm', Buffer.from(process.env.SECRET_FA, 'hex'), iv);
            const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
            const authTag = cipher.getAuthTag();
            const encryptedSecret = `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
            const update = await db.execute({
                sql: 'update users set secret = :secret where username =:username',
                args: { username, secret: encryptedSecret }
            })
            if (update.rowsAffected === 0) {
                return null;
            }
            return { qrCode, secret };
        } catch (e) {
            console.error(e);
            return null;
        }
    }
    static async verify2FA({ input }) {
        const { username } = input;
        const { token } = input.data;
        try {
            const user = await db.execute({
                sql: 'select username, fa, secret from users where username =:username',
                args: { username }
            })
            console.log('hola')
            if (user.rows.length===0 || user.rows[0].username === null || user.rows[0].username === undefined) return null;
            const [ivHex, authTagHex, encryptedHex] = user.rows[0].secret.split(':');
            const decipher = crypto.createDecipheriv(
                'aes-256-gcm',
                Buffer.from(process.env.SECRET_FA, 'hex'),
                Buffer.from(ivHex, 'hex')
            );
            decipher.setAuthTag(Buffer.from(authTagHex, 'hex'));

            const decrypted = Buffer.concat([
                decipher.update(Buffer.from(encryptedHex, 'hex')),
                decipher.final(),
            ]);
            console.log('hola2')
            const { valid } = await verify({ secret: decrypted.toString('utf8'), token })
            if (!valid) return null;
            console.log('hola3')
            if (user.rows[0].fa === 0) {
                const result = await db.execute({
                    sql: 'update users set fa =1 where username =:username',
                    args: {username}
                })
                if (result.rowsAffected === 0) return null;
                return 1;
            }
            const createdtoken = createtoken({ username: user.rows[0].username, id: user.rows[0].id, fa: 0 });
            return createdtoken
        } catch (e) {
            console.error(e);
            return null;
        }
    }
    static async delete2FA({username}){
        try{
            const result = await db.execute({
                sql: 'update users set secret=null, fa=0 where username=:username',
                args: {username}
            })
            if(result.rowsAffected===0)return null;
            return 1;
        }catch(e){
            console.error(e);
            return null;
        }
    }
}