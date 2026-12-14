
import pg from "pg";
import dotenv from "dotenv";

dotenv.config();

const { Pool } = pg;

pg.types.setTypeParser(1082, (value) => value);

// PostgreSQL connection pool
const pool = new Pool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,

  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

// Handle unexpected database errors
pool.on("error", (error) => {
  console.error("PostgreSQL pool error:", error.message);
});

// Test database connection
export const testConnection = async () => {
  try {
    const result = await pool.query(
      "SELECT NOW() AS current_time"
    );

    console.log("PostgreSQL connected successfully");
    console.log(
      "Database time:",
      result.rows[0].current_time
    );

    return true;
  } catch (error) {
    console.error(
      "Database connection failed:",
      error.message
    );

    return false;
  }
};

export default pool;
