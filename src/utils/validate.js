import { AppError } from "./app-error.js";

export function parseBody(schema, body) {
    const result = schema.safeParse(body);

    if (!result.success) {
        throw new AppError(
            400,
            "Validation failed",
            "VALIDATION_ERROR",
            result.error.flatten()
        );
    }

    return result.data;
}