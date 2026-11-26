export class AppError extends Error {
    constructor(
        statusCode,
        message,
        code = "INTERNAL_ERROR",
        details = null
    ) {
        super(message);

        this.statusCode = statusCode;
        this.code = code;
        this.details = details;

        this.isOperational = true;
    }
}