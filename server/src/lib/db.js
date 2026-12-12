import mongoose from 'mongoose';

const globalCache = globalThis.__spMongoose || (globalThis.__spMongoose = { conn: null, promise: null });

export async function connectDB() {
  if (mongoose.connection.readyState === 1 && globalCache.conn) return globalCache.conn;
  if (!globalCache.promise || mongoose.connection.readyState === 0) {
    globalCache.promise = mongoose
      .connect(process.env.MONGODB_URI, {
        serverSelectionTimeoutMS: 8000,
        socketTimeoutMS: 25000,
        maxPoolSize: 100,
        minPoolSize: 5,
        maxIdleTimeMS: 30000,
        compressors: ['zlib'],
      })
      .then((m) => {
        globalCache.conn = m;
        return m;
      })
      .catch((e) => {
        globalCache.promise = null;
        throw e;
      });
  }
  return globalCache.promise;
}
