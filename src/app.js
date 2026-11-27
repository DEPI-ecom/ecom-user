import express from "express";
import helmet from "helmet";

import authRoutes from "./routes/auth.routes.js";
import userRoutes from "./routes/user.routes.js";
import healthRoutes from "./routes/health.routes.js";
import internalRoutes from "./routes/internal.routes.js";

import {
    notFound,
    errorHandler
} from "./middleware/error.middleware.js";

const app = express();

app.use(helmet());

app.use(express.json({
    limit: "10kb"
}));

app.use("/auth", authRoutes);
app.use("/users", userRoutes);
app.use("/health", healthRoutes);
app.use("/internal", internalRoutes);

app.use(notFound);
app.use(errorHandler);

export default app;