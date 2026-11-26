import { z } from "zod";

import { prisma } from "../lib/prisma.js";
import { AppError } from "../utils/app-error.js";
import { parseBody } from "../utils/validate.js";

const userSelect = {
    id: true,
    name: true,
    email: true,
    phone: true,
    role: true,
    createdAt: true
};

const updateProfileSchema = z.object({
    name: z.string().trim().min(2).max(80).optional(),

    phone: z.string().trim().min(7).max(20).optional()
}).refine(
    data => Object.values(data).some(value => value !== undefined),
    {
        message: "At least one field must be provided"
    }
);

export async function getProfile(req, res) {
    const user = await prisma.user.findUnique({
        where: {
            id: req.authUserId
        },
        select: userSelect
    });

    if (!user) {
        throw new AppError(
            404,
            "User not found",
            "USER_NOT_FOUND"
        );
    }

    res.status(200).json({
        data: {
            user
        }
    });
}

export async function updateProfile(req, res) {
    const input = parseBody(updateProfileSchema, req.body);

    const user = await prisma.user.update({
        where: {
            id: req.authUserId
        },
        data: input,
        select: userSelect
    });

    res.status(200).json({
        data: {
            user
        }
    });
}