// PostgreSQL Backend API Server for Blockly Query Builder
// Save this as server.js and run with: node server.js

const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');

const app = express();

// Enable CORS with specific options
app.use(cors({
  origin: '*', // Allow all origins (for development)
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: true
}));

app.use(express.json());

// Handle preflight requests
app.options('*', cors());

let pool = null;

// Connect to PostgreSQL
app.post('/api/connect', async (req, res) => {
  try {
    const { host, port, database, user, password } = req.body;
    
    pool = new Pool({
      host,
      port: parseInt(port),
      database,
      user,
      password,
    });
    
    // Test connection
    await pool.query('SELECT NOW()');
    
    res.json({ success: true, message: 'Connected successfully' });
  } catch (err) {
    console.error('Connection error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Get list of tables
app.post('/api/tables', async (req, res) => {
  try {
    if (!pool) {
      return res.status(400).json({ error: 'Not connected to database' });
    }
    
    const result = await pool.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
      AND table_type = 'BASE TABLE'
      ORDER BY table_name
    `);
    
    const tables = result.rows.map(row => row.table_name);
    res.json({ tables });
  } catch (err) {
    console.error('Error fetching tables:', err);
    res.status(500).json({ error: err.message });
  }
});

// Get columns for a specific table
app.post('/api/columns', async (req, res) => {
  try {
    if (!pool) {
      return res.status(400).json({ error: 'Not connected to database' });
    }
    
    const { table } = req.body;
    
    const result = await pool.query(`
      SELECT column_name, data_type 
      FROM information_schema.columns 
      WHERE table_schema = 'public' 
      AND table_name = $1
      ORDER BY ordinal_position
    `, [table]);
    
    const columns = result.rows.map(row => row.column_name);
    res.json({ columns });
  } catch (err) {
    console.error('Error fetching columns:', err);
    res.status(500).json({ error: err.message });
  }
});

// Execute SQL query
app.post('/api/query', async (req, res) => {
  try {
    if (!pool) {
      return res.status(400).json({ error: 'Not connected to database' });
    }
    
    const { query } = req.body;
    
    // Basic security check - prevent multiple statements
    if (query.split(';').filter(s => s.trim()).length > 1) {
      return res.status(400).json({ error: 'Multiple statements not allowed' });
    }
    
    const result = await pool.query(query);
    
    res.json({
      success: true,
      rows: result.rows,
      rowCount: result.rowCount,
      fields: result.fields?.map(f => ({ name: f.name, dataType: f.dataTypeID }))
    });
  } catch (err) {
    console.error('Query error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Disconnect from database
app.post('/api/disconnect', async (req, res) => {
  try {
    if (pool) {
      await pool.end();
      pool = null;
    }
    res.json({ success: true, message: 'Disconnected successfully' });
  } catch (err) {
    console.error('Disconnect error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', connected: pool !== null });
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`PostgreSQL API Server running on http://localhost:${PORT}`);
  console.log('Ready to accept connections from Blockly Query Builder');
});

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('\nShutting down server...');
  if (pool) {
    await pool.end();
  }
  process.exit(0);
});