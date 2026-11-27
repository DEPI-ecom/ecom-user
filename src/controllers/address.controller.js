
import { z } from "zod";

import { prisma } from "../lib/prisma.js";
import { AppError } from "../utils/app-error.js";
import { parseBody } from "../utils/validate.js";

const createAddressSchema = z.object({
    label: z.string().trim().min(2).max(40),
    recipientName: z.string().trim().min(2).max(80),
    phone: z.string().trim().min(7).max(20),
    street: z.string().trim().min(5).max(200),
    city: z.string().trim().min(2).max(80),
    state: z.string().trim().max(80).optional(),
    postalCode: z.string().trim().max(20).optional(),
    isDefault: z.boolean().optional()
});

const updateAddressSchema = createAddressSchema.partial().refine(
    data => Object.keys(data).length > 0,
    {
        message: "At least one field must be provided"
    }
);

export async function getAddresses(req, res) {
    const addresses = await prisma.address.findMany({
        where: {
            userId: req.authUserId
        },
        orderBy: [
            { isDefault: "desc" },
            { createdAt: "desc" }
        ]
    });

    res.status(200).json({
        data: { addresses }
    });
}

export async function createAddress(req, res) {
    const input = parseBody(createAddressSchema, req.body);

    const addressCount = await prisma.address.count({
        where: {
            userId: req.authUserId
        }
    });

    const shouldBeDefault =
        input.isDefault === true || addressCount === 0;

    const address = await prisma.$transaction(async (tx) => {
        if (shouldBeDefault) {
            await tx.address.updateMany({
                where: {
                    userId: req.authUserId
                },
                data: {
                    isDefault: false
                }
            });
        }

        return tx.address.create({
            data: {
                ...input,
                isDefault: shouldBeDefault,
                userId: req.authUserId
            }
        });
    });

    res.status(201).json({
        data: { address }
    });
}

export async function updateAddress(req, res) {
    const input = parseBody(updateAddressSchema, req.body);

    const existingAddress = await prisma.address.findFirst({
        where: {
            id: req.params.addressId,
            userId: req.authUserId
        }
    });

    if (!existingAddress) {
        throw new AppError(
            404,
            "Address not found",
            "ADDRESS_NOT_FOUND"
        );
    }

    const address = await prisma.$transaction(async (tx) => {
        if (input.isDefault === true) {
            await tx.address.updateMany({
                where: {
                    userId: req.authUserId
                },
                data: {
                    isDefault: false
                }
            });
        }

        return tx.address.update({
            where: {
                id: existingAddress.id
            },
            data: input
        });
    });

    res.status(200).json({
        data: { address }
    });
}

// Internal: called by the Order service during checkout. The caller forwards the customer's JWT.
export async function getInternalAddress(req, res) {
    if (req.params.userId !== req.authUserId) {
        throw new AppError(
            403,
            "Token does not match the requested user",
            "FORBIDDEN"
        );
    }

    const address = await prisma.address.findFirst({
        where: {
            id: req.params.addressId,
            userId: req.authUserId
        }
    });

    if (!address) {
        throw new AppError(
            404,
            "Address not found",
            "ADDRESS_NOT_FOUND"
        );
    }

    res.status(200).json({
        data: { address }
    });
}

export async function deleteAddress(req, res) {
    const existingAddress = await prisma.address.findFirst({
        where: {
            id: req.params.addressId,
            userId: req.authUserId
        }
    });

    if (!existingAddress) {
        throw new AppError(
            404,
            "Address not found",
            "ADDRESS_NOT_FOUND"
        );
    }

    await prisma.$transaction(async (tx) => {
        await tx.address.delete({
            where: {
                id: existingAddress.id
            }
        });

        if (existingAddress.isDefault) {
            const nextAddress = await tx.address.findFirst({
                where: {
                    userId: req.authUserId
                },
                orderBy: {
                    createdAt: "asc"
                }
            });

            if (nextAddress) {
                await tx.address.update({
                    where: {
                        id: nextAddress.id
                    },
                    data: {
                        isDefault: true
                    }
                });
            }
        }
    });

    res.status(200).json({
        data: {
            message: "Address deleted successfully"
        }
    });
}
