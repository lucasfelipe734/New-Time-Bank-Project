const mysql = require('mysql2/promise');

if (!process.env.DB_USER) {
  throw new Error('Defina DB_USER e as demais variaveis do banco no arquivo .env.');
}

const pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME || 'new_time_bank',
  waitForConnections: true,
  connectionLimit: 5,
  queueLimit: 0,
  decimalNumbers: true,
});

module.exports = pool;
