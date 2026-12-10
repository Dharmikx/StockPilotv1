import "dotenv/config";
import app from "./app.js";
import { connectDB } from "./lib/db.js";
const port = Number(process.env.PORT) || 5000;
try {
  if (!process.env.MONGODB_URI)
    throw new Error("MONGODB_URI is missing from server/.env");
  await connectDB();
  const server = app.listen(port, "127.0.0.1", () =>
    console.log(
      `StockPilot API listening on 127.0.0.1:${port} (MongoDB connected)`,
    ),
  );
  server.on("error", (error) => console.error("HTTP server error:", error));
} catch (error) {
  console.error("API startup failed:", error);
  process.exitCode = 1;
}
app.get('/', (req, res) => {
  res.status(200).json({ status: 'ok', message: 'StockPilot API is running' });
});

// Keep local development working while allowing Vercel to import `app`
if (process.env.NODE_ENV !== "production") {
  const PORT = process.env.PORT || 5000;
  app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
}

export default app; // Use `module.exports = app;` if you are using CommonJS (`require`)