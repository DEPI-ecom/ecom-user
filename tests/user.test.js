
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';

import app from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';

const email = `test-${Date.now()}@example.com`;
const password = 'TestPassword123';

let token;
let addressId;

after(async () => {
    await prisma.user.deleteMany({
        where: { email }
    });

    await prisma.$disconnect();
});

test('User Service main functionality', async (t) => {
    await t.test('register a new user', async () => {
        const response = await request(app)
            .post('/auth/register')
            .send({
                name: 'Test User',
                email,
                phone: '01012345678',
                password
            });

        assert.equal(response.status, 201);
        assert.ok(response.body.data.user);
        assert.ok(response.body.data.token);

        token = response.body.data.token;
    });

    await t.test('reject duplicate registration', async () => {
        const response = await request(app)
            .post('/auth/register')
            .send({
                name: 'Test User',
                email,
                phone: '01012345678',
                password
            });

        assert.ok(response.status >= 400);
    });

    await t.test('log in successfully', async () => {
        const response = await request(app)
            .post('/auth/login')
            .send({ email, password });

        assert.equal(response.status, 200);
        assert.ok(response.body.data.token);
    });

    await t.test('reject invalid login credentials', async () => {
        const response = await request(app)
            .post('/auth/login')
            .send({
                email,
                password: 'WrongPassword123'
            });

        assert.ok(response.status >= 400);
    });

    await t.test('reject access without authentication', async () => {
        const response = await request(app)
            .get('/users/me');

        assert.equal(response.status, 401);
    });

    await t.test('retrieve and update profile', async () => {
        const profile = await request(app)
            .get('/users/me')
            .set('Authorization', `Bearer ${token}`);

        assert.equal(profile.status, 200);
        assert.equal(profile.body.data.user.email, email);

        const update = await request(app)
            .put('/users/me')
            .set('Authorization', `Bearer ${token}`)
            .send({ name: 'Updated Test User' });

        assert.equal(update.status, 200);
        assert.equal(update.body.data.user.name, 'Updated Test User');
    });

    await t.test('create an address', async () => {
        const response = await request(app)
            .post('/users/me/addresses')
            .set('Authorization', `Bearer ${token}`)
            .send({
                label: 'Home',
                recipientName: 'Test User',
                phone: '01012345678',
                street: 'Test Street',
                city: 'Giza'
            });

        assert.equal(response.status, 201);
        assert.ok(response.body.data.address.id);

        addressId = response.body.data.address.id;
    });

    await t.test('retrieve addresses', async () => {
        const response = await request(app)
            .get('/users/me/addresses')
            .set('Authorization', `Bearer ${token}`);

        assert.equal(response.status, 200);
        assert.ok(
            response.body.data.addresses.some(
                (address) => address.id === addressId
            )
        );
    });

    await t.test('update an address', async () => {
        const response = await request(app)
            .put(`/users/me/addresses/${addressId}`)
            .set('Authorization', `Bearer ${token}`)
            .send({ city: 'Cairo' });

        assert.equal(response.status, 200);
    });

    await t.test('delete an address', async () => {
        const response = await request(app)
            .delete(`/users/me/addresses/${addressId}`)
            .set('Authorization', `Bearer ${token}`);

        assert.equal(response.status, 200);
    });
});
