const express = require('express');
const cors = require('cors');
const chatRoutes = require('./routes/chatRoutes');
const morgan = require('morgan');

const app = express();

app.use(cors());
app.use(morgan("dev"));
app.use(express.json());

// Routes
app.use('/api', chatRoutes);

module.exports = app;
