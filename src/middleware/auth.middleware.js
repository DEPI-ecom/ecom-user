import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { AppError } from "../utils/app-error.js";

export function authenticate(req, res, next) {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return next(
            new AppError(
                401,
                "Authentication token is required",
                "UNAUTHORIZED"
            )
        );
    }

    const token = authHeader.split(" ")[1];

    try {
        const decoded = jwt.verify(token, env.JWT_SECRET);

        req.authUserId = decoded.sub;

        next();
    } catch {
        next(
            new AppError(
                401,
                "Invalid or expired authentication token",
                "INVALID_TOKEN"
            )
        );
    }
}