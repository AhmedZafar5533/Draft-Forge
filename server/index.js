const dotenv = require('dotenv');
dotenv.config();

const app = require('./src/app');

const port = process.env.PORT || 3001;

app.listen(port, () => {
  console.log(`AI Server running on http://localhost:${port}`);
});
