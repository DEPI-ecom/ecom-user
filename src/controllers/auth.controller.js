import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";

import { prisma } from "../lib/prisma.js";
import { env } from "../config/env.js";
import { AppError } from "../utils/app-error.js";
import { parseBody } from "../utils/validate.js";

const registerSchema = z.object({
    name: z.string().trim().min(2).max(80),

    email: z.string().trim().email().transform(
        value => value.toLowerCase()
    ),

    phone: z.string().trim().min(7).max(20),

    password: z.string().min(8).max(72)
});

const loginSchema = z.object({
    email: z.string().trim().email().transform(
        value => value.toLowerCase()
    ),

    password: z.string().min(1)
});

const userSelect = {
    id: true,
    name: true,
    email: true,
    phone: true,
    role: true,
    createdAt: true
};

function createToken(userId) {
    return jwt.sign(
        { sub: userId },
        env.JWT_SECRET,
        { expiresIn: env.JWT_EXPIRES_IN }
    );
}

export async function register(req, res) {
    const input = parseBody(registerSchema, req.body);

    const existingUser = await prisma.user.findUnique({
        where: {
            email: input.email
        }
    });

    if (existingUser) {
        throw new AppError(
            409,
            "An account with this email already exists",
            "EMAIL_ALREADY_EXISTS"
        );
    }

    const passwordHash = await bcrypt.hash(
        input.password,
        12
    );

    const user = await prisma.user.create({
        data: {
            name: input.name,
            email: input.email,
            phone: input.phone,
            passwordHash
        },
        select: userSelect
    });

    const token = createToken(user.id);

    res.status(201).json({
        data: {
            user,
            token
        }
    });
}

export async function login(req, res) {
    const input = parseBody(loginSchema, req.body);

    const user = await prisma.user.findUnique({
        where: {
            email: input.email
        }
    });

    if (!user) {
        throw new AppError(
            401,
            "Invalid email or password",
            "INVALID_CREDENTIALS"
        );
    }

    const passwordMatches = await bcrypt.compare(
        input.password,
        user.passwordHash
    );

    if (!passwordMatches) {
        throw new AppError(
            401,
            "Invalid email or password",
            "INVALID_CREDENTIALS"
        );
    }

    const token = createToken(user.id);

    const { passwordHash, ...safeUser } = user;

    res.status(200).json({
        data: {
            user: safeUser,
            token
        }
    });
}