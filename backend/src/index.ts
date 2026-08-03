import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import { WebSocketServer } from 'ws';
import cors from 'cors';
import dotenv from 'dotenv';
import authRoutes from './routes/authRoutes';
import restaurantRoutes from './routes/restaurantRoutes';
import waitlistRoutes from './routes/waitlistRoutes';
import voiceRoutes from './routes/voiceRoutes';
import crmRoutes from './routes/crmRoutes';
import marketingRoutes from './routes/marketingRoutes';
import paymentRoutes from './routes/paymentRoutes';
import receiptRoutes from './routes/receiptRoutes';
import { handleVoiceStream } from './services/voiceAgentService';

// Load environment variables
dotenv.config();

const app = express();
const server = http.createServer(app);

// Configure CORS
const clientUrl = process.env.CLIENT_URL || 'http://localhost:3000';
app.use(cors({
  origin: clientUrl,
  credentials: true,
}));

// Stripe webhook needs raw body — must be before express.json()
app.use('/api/payments/webhook', express.raw({ type: 'application/json' }));
app.use(express.json());

// Socket.io initialization
const io = new Server(server, {
  cors: {
    origin: clientUrl,
    methods: ['GET', 'POST'],
    credentials: true,
  }
});

// Real-time communication listener
io.on('connection', (socket) => {
  console.log(`User connected: ${socket.id}`);

  // Join a room for a specific restaurant/branch for targeted events
  socket.on('join_branch', (branchId: string) => {
    socket.join(branchId);
    console.log(`Socket ${socket.id} joined branch room: ${branchId}`);
  });

  socket.on('disconnect', () => {
    console.log(`User disconnected: ${socket.id}`);
  });
});

// Make socket server accessible to controllers via req.app.get('io')
app.set('io', io);

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/restaurant', restaurantRoutes);
app.use('/api/waitlist', waitlistRoutes);
app.use('/api/voice', voiceRoutes);
app.use('/api/crm', crmRoutes);
app.use('/api/marketing', marketingRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/receipts', receiptRoutes);

// Health Check
app.get('/api/health', (req, res) => {
  res.status(200).json({ status: 'OK', timestamp: new Date() });
});

// Global Error Handler
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('Unhandled Server Error:', err);
  res.status(err.status || 500).json({
    message: err.message || 'An unexpected error occurred on the server',
  });
});

// Standard WebSocket Server for Twilio Media Streams
const wss = new WebSocketServer({ noServer: true });

wss.on('connection', (ws) => {
  handleVoiceStream(ws);
});

// Handle upgrade from HTTP server to standard WebSocket for /media-stream
server.on('upgrade', (request, socket, head) => {
  const url = request.url || '';
  if (url.startsWith('/media-stream')) {
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  }
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
