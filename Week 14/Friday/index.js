const express = require('express');
const cors = require('cors');
const { body, param, validationResult } = require('express-validator');

const app = express();


const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map(origin => origin.trim())
  .filter(Boolean);

const corsOptions = {
  origin(origin, callback) {
    if (!origin) return callback(null, true);
    if (allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    const err = new Error(`Origin not allowed by CORS: ${origin}`);
    err.status = 403;
    return callback(err);
  },
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization']
};


app.use(cors(corsOptions));
app.use(express.json());

app.use((req, res, next) => {
  console.log(`${req.method} ${req.url}`);
  next();
});

let posts = [
  { id: 1, title: 'First Post', body: 'Hello world' }
];
let users = [];

function handleValidationErrors(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      error: 'Validation failed',
      details: errors.array().map(err => ({
        field: err.path,
        message: err.msg
      }))
    });
  }
  next();
}

app.get('/', (req, res) => {
  res.status(200).json({ message: 'API is running!' });
});

app.get('/api/posts', (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.max(1, parseInt(req.query.limit, 10) || 20);
  const start = (page - 1) * limit;
  const paginated = posts.slice(start, start + limit);

  res.status(200).json({
    page,
    limit,
    total: posts.length,
    data: paginated
  });
});

app.get(
  '/api/posts/:id',
  [param('id').isInt({ min: 1 }).withMessage('id must be a positive integer')],
  handleValidationErrors,
  (req, res) => {
    const id = parseInt(req.params.id, 10);
    const post = posts.find(p => p.id === id);
    if (!post) return res.status(404).json({ error: 'Post not found' });
    res.status(200).json(post);
  }
);

app.post(
  '/api/posts',
  [
    body('title').trim().notEmpty().withMessage('title is required'),
    body('body').trim().notEmpty().withMessage('body is required')
  ],
  handleValidationErrors,
  (req, res) => {
    const newPost = {
      id: Date.now(),
      title: req.body.title,
      body: req.body.body
    };
    posts.push(newPost);
    res.status(201).json(newPost);
  }
);

app.put(
  '/api/posts/:id',
  [
    param('id').isInt({ min: 1 }).withMessage('id must be a positive integer'),
    body('title').optional().trim().notEmpty().withMessage('title cannot be empty'),
    body('body').optional().trim().notEmpty().withMessage('body cannot be empty')
  ],
  handleValidationErrors,
  (req, res) => {
    const id = parseInt(req.params.id, 10);
    const idx = posts.findIndex(p => p.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Post not found' });

    posts[idx] = {
      ...posts[idx],
      ...(req.body.title !== undefined && { title: req.body.title }),
      ...(req.body.body !== undefined && { body: req.body.body })
    };
    res.status(200).json(posts[idx]);
  }
);

app.delete(
  '/api/posts/:id',
  [param('id').isInt({ min: 1 }).withMessage('id must be a positive integer')],
  handleValidationErrors,
  (req, res) => {
    const id = parseInt(req.params.id, 10);
    const before = posts.length;
    posts = posts.filter(p => p.id !== id);
    if (posts.length === before) return res.status(404).json({ error: 'Post not found' });
    res.status(204).send();
  }
);

app.get('/api/users', (req, res) => {
  res.status(200).json(users);
});

app.post(
  '/api/users',
  [
    body('name').trim().notEmpty().withMessage('name is required'),
    body('email').trim().isEmail().withMessage('valid email is required').normalizeEmail()
  ],
  handleValidationErrors,
  (req, res) => {
    const newUser = {
      id: Date.now(),
      name: req.body.name,
      email: req.body.email
    };
    users.push(newUser);
    res.status(201).json(newUser);
  }
);

app.put(
  '/api/users/:id',
  [
    param('id').isInt({ min: 1 }).withMessage('id must be a positive integer'),
    body('name').optional().trim().notEmpty().withMessage('name cannot be empty'),
    body('email').optional().trim().isEmail().withMessage('valid email is required').normalizeEmail()
  ],
  handleValidationErrors,
  (req, res) => {
    const id = parseInt(req.params.id, 10);
    const idx = users.findIndex(u => u.id === id);
    if (idx === -1) return res.status(404).json({ error: 'User not found' });

    users[idx] = {
      ...users[idx],
      ...(req.body.name !== undefined && { name: req.body.name }),
      ...(req.body.email !== undefined && { email: req.body.email })
    };
    res.status(200).json(users[idx]);
  }
);

app.delete(
  '/api/users/:id',
  [param('id').isInt({ min: 1 }).withMessage('id must be a positive integer')],
  handleValidationErrors,
  (req, res) => {
    const id = parseInt(req.params.id, 10);
    const before = users.length;
    users = users.filter(u => u.id !== id);
    if (users.length === before) return res.status(404).json({ error: 'User not found' });
    res.status(204).send();
  }
);

app.use((req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

app.use((err, req, res, next) => {
  console.error(err.stack);
  const status = err.status || 500;
  res.status(status).json({ error: err.message || 'Internal Server Error' });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on port ${PORT}`);
});