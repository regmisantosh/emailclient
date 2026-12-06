const express = require('express');
const path = require('path');
const config = require('./config/env');
const authRoutes = require('./routes/auth.routes');
const mailRoutes = require('./routes/mail.routes');

const app = express();
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

// Core middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(PUBLIC_DIR));

// API routes
app.use('/api', authRoutes);
app.use('/api', mailRoutes);

// Frontend entrypoint
app.get('/', (req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

app.listen(config.server.port, () => {
  console.log('\n📧 MyOwnMail Web Server');
  console.log('='.repeat(50));
  console.log(`🚀 Server running at: http://localhost:${config.server.port}`);
  console.log('📝 Open your browser and navigate to the URL above');
  console.log(`${'='.repeat(50)}\n`);
});
