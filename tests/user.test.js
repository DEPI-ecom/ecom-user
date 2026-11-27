import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';

// These tests use the real users_db. Every test user gets this email prefix so the
// cleanup in afterAll only ever deletes data created by this file.
const EMAIL_PREFIX = 'vitest-user-';
const uniqueEmail = () =>
    `${EMAIL_PREFIX}${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;

const PASSWORD = 'StrongPassword123!';

const validAddress = {
    label: 'Home',
    recipientName: 'Test Customer',
    phone: '+201000000000',
    street: '12 Example Street',
    city: 'Giza',
    postalCode: '12345'
};

const bearer = (token) => ({ Authorization: `Bearer ${token}` });

async function registerUser(overrides = {}) {
    const credentials = {
        name: 'Test Customer',
        email: uniqueEmail(),
        phone: '+201000000000',
        password: PASSWORD,
        ...overrides
    };
    const res = await request(app).post('/auth/register').send(credentials);
    return { credentials, res };
}

async function createLoggedInUser() {
    const { credentials, res } = await registerUser();
    return { credentials, token: res.body.data.token, user: res.body.data.user };
}

async function createAddress(token, overrides = {}) {
    return request(app)
        .post('/users/me/addresses')
        .set(bearer(token))
        .send({ ...validAddress, ...overrides });
}

afterAll(async () => {
    const users = await prisma.user.findMany({
        where: { email: { startsWith: EMAIL_PREFIX } },
        select: { id: true }
    });
    const ids = users.map((user) => user.id);
    await prisma.address.deleteMany({ where: { userId: { in: ids } } });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
    await prisma.$disconnect();
});

describe('user service own routes', () => {
    it('GET /health', async () => {
        const res = await request(app).get('/health');
        expect(res.status).toBe(200);
    });

    it('unknown routes return 404 ROUTE_NOT_FOUND', async () => {
        const res = await request(app).get('/nope');
        expect(res.status).toBe(404);
        expect(res.body.error.code).toBe('ROUTE_NOT_FOUND');
    });
});

describe('registration', () => {
    it('creates a customer and never returns the password hash', async () => {
        const { credentials, res } = await registerUser();

        expect(res.status).toBe(201);
        expect(res.body.data.user).toMatchObject({
            name: credentials.name,
            email: credentials.email,
            phone: credentials.phone
        });
        expect(res.body.data.user.id).toBeTruthy();
        expect(res.body.data.user.role).toBeTruthy();
        expect(res.body.data.token).toBeTruthy();
        expect(JSON.stringify(res.body)).not.toContain('passwordHash');
        expect(JSON.stringify(res.body)).not.toContain(PASSWORD);
    });

    it('rejects a duplicate email with 409 EMAIL_ALREADY_EXISTS', async () => {
        const { credentials } = await registerUser();
        const res = await request(app).post('/auth/register').send(credentials);

        expect(res.status).toBe(409);
        expect(res.body.error.code).toBe('EMAIL_ALREADY_EXISTS');
    });

    it('treats email case-insensitively', async () => {
        const email = uniqueEmail();
        await registerUser({ email: email.toUpperCase() });

        const res = await request(app).post('/auth/login').send({ email, password: PASSWORD });
        expect(res.status).toBe(200);
    });

    it.each([
        ['a missing name', { name: undefined }],
        ['an invalid email', { email: 'not-an-email' }],
        ['a missing phone', { phone: undefined }],
        ['a password shorter than 8 characters', { password: 'short' }]
    ])('rejects %s with 400 VALIDATION_ERROR', async (_label, overrides) => {
        const { res } = await registerUser(overrides);

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
});

describe('login', () => {
    it('returns a token and the user for valid credentials', async () => {
        const { credentials } = await registerUser();
        const res = await request(app)
            .post('/auth/login')
            .send({ email: credentials.email, password: credentials.password });

        expect(res.status).toBe(200);
        expect(res.body.data.token).toBeTruthy();
        expect(res.body.data.user.email).toBe(credentials.email);
        expect(JSON.stringify(res.body)).not.toContain('passwordHash');
    });

    it('rejects a wrong password and an unknown email with the same 401', async () => {
        const { credentials } = await registerUser();

        const wrongPassword = await request(app)
            .post('/auth/login')
            .send({ email: credentials.email, password: 'WrongPassword123!' });
        const unknownEmail = await request(app)
            .post('/auth/login')
            .send({ email: uniqueEmail(), password: PASSWORD });

        expect(wrongPassword.status).toBe(401);
        expect(unknownEmail.status).toBe(401);
        expect(wrongPassword.body.error.code).toBe('INVALID_CREDENTIALS');
        expect(unknownEmail.body.error.code).toBe('INVALID_CREDENTIALS');
        expect(wrongPassword.body.error.message).toBe(unknownEmail.body.error.message);
    });

    it('rejects a missing password with 400 VALIDATION_ERROR', async () => {
        const res = await request(app).post('/auth/login').send({ email: uniqueEmail() });
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
});

describe('authentication', () => {
    it.each([
        ['GET', '/users/me'],
        ['PUT', '/users/me'],
        ['GET', '/users/me/addresses'],
        ['POST', '/users/me/addresses']
    ])('%s %s without a token -> 401 UNAUTHORIZED', async (method, path) => {
        const res = await request(app)[method.toLowerCase()](path).send({});
        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe('UNAUTHORIZED');
    });

    it('rejects an invalid token with 401 INVALID_TOKEN', async () => {
        const res = await request(app).get('/users/me').set(bearer('not.a.real.token'));
        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe('INVALID_TOKEN');
    });
});

describe('profile', () => {
    it('GET /users/me returns the authenticated user', async () => {
        const { token, user } = await createLoggedInUser();
        const res = await request(app).get('/users/me').set(bearer(token));

        expect(res.status).toBe(200);
        expect(res.body.data.user).toMatchObject({ id: user.id, email: user.email });
        expect(JSON.stringify(res.body)).not.toContain('passwordHash');
    });

    it('PUT /users/me updates name and phone and persists them', async () => {
        const { token } = await createLoggedInUser();
        const update = await request(app)
            .put('/users/me')
            .set(bearer(token))
            .send({ name: 'Updated Name', phone: '+201111111111' });

        expect(update.status).toBe(200);
        expect(update.body.data.user).toMatchObject({ name: 'Updated Name', phone: '+201111111111' });

        const profile = await request(app).get('/users/me').set(bearer(token));
        expect(profile.body.data.user.name).toBe('Updated Name');
    });

    it('PUT /users/me rejects an empty update with 400', async () => {
        const { token } = await createLoggedInUser();
        const res = await request(app).put('/users/me').set(bearer(token)).send({});
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
});

describe('addresses', () => {
    it('makes the first address the default automatically', async () => {
        const { token } = await createLoggedInUser();
        const res = await createAddress(token);

        expect(res.status).toBe(201);
        expect(res.body.data.address).toMatchObject({
            label: 'Home',
            street: '12 Example Street',
            city: 'Giza',
            isDefault: true
        });
    });

    it('keeps a second address non-default unless asked', async () => {
        const { token } = await createLoggedInUser();
        const first = await createAddress(token);
        const second = await createAddress(token, { label: 'Work' });

        expect(second.status).toBe(201);
        expect(second.body.data.address.isDefault).toBe(false);

        const list = await request(app).get('/users/me/addresses').set(bearer(token));
        const defaults = list.body.data.addresses.filter((a) => a.isDefault);
        expect(defaults.map((a) => a.id)).toEqual([first.body.data.address.id]);
    });

    it('moves the default when a new address is created with isDefault', async () => {
        const { token } = await createLoggedInUser();
        await createAddress(token);
        const second = await createAddress(token, { label: 'Work', isDefault: true });

        const list = await request(app).get('/users/me/addresses').set(bearer(token));
        expect(list.body.data.addresses).toHaveLength(2);
        expect(list.body.data.addresses[0].id).toBe(second.body.data.address.id); // default first
        expect(list.body.data.addresses.filter((a) => a.isDefault)).toHaveLength(1);
    });

    it('updates an address', async () => {
        const { token } = await createLoggedInUser();
        const created = await createAddress(token);
        const id = created.body.data.address.id;

        const res = await request(app)
            .put(`/users/me/addresses/${id}`)
            .set(bearer(token))
            .send({ city: 'Cairo', label: 'Office' });

        expect(res.status).toBe(200);
        expect(res.body.data.address).toMatchObject({ id, city: 'Cairo', label: 'Office' });
    });

    it('rejects an empty address update with 400', async () => {
        const { token } = await createLoggedInUser();
        const created = await createAddress(token);

        const res = await request(app)
            .put(`/users/me/addresses/${created.body.data.address.id}`)
            .set(bearer(token))
            .send({});
        expect(res.status).toBe(400);
    });

    it.each([
        ['label', 'label'],
        ['recipientName', 'recipientName'],
        ['phone', 'phone'],
        ['street', 'street'],
        ['city', 'city']
    ])('rejects an address with a missing %s', async (_name, field) => {
        const { token } = await createLoggedInUser();
        const res = await createAddress(token, { [field]: undefined });

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it("cannot read, update or delete another user's address", async () => {
        const owner = await createLoggedInUser();
        const other = await createLoggedInUser();
        const created = await createAddress(owner.token);
        const id = created.body.data.address.id;

        const list = await request(app).get('/users/me/addresses').set(bearer(other.token));
        expect(list.body.data.addresses).toEqual([]);

        const update = await request(app)
            .put(`/users/me/addresses/${id}`)
            .set(bearer(other.token))
            .send({ city: 'Hacked' });
        expect(update.status).toBe(404);
        expect(update.body.error.code).toBe('ADDRESS_NOT_FOUND');

        const remove = await request(app).delete(`/users/me/addresses/${id}`).set(bearer(other.token));
        expect(remove.status).toBe(404);
    });

    it('deletes an address and promotes another one to default', async () => {
        const { token } = await createLoggedInUser();
        const first = await createAddress(token); // default
        const second = await createAddress(token, { label: 'Work' });

        const remove = await request(app)
            .delete(`/users/me/addresses/${first.body.data.address.id}`)
            .set(bearer(token));
        expect(remove.status).toBe(200);

        const list = await request(app).get('/users/me/addresses').set(bearer(token));
        expect(list.body.data.addresses).toHaveLength(1);
        expect(list.body.data.addresses[0]).toMatchObject({
            id: second.body.data.address.id,
            isDefault: true
        });
    });

    it('returns 404 ADDRESS_NOT_FOUND when deleting the same address twice', async () => {
        const { token } = await createLoggedInUser();
        const created = await createAddress(token);
        const path = `/users/me/addresses/${created.body.data.address.id}`;

        await request(app).delete(path).set(bearer(token));
        const again = await request(app).delete(path).set(bearer(token));

        expect(again.status).toBe(404);
        expect(again.body.error.code).toBe('ADDRESS_NOT_FOUND');
    });
});