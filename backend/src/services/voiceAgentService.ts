import WebSocket from 'ws';
import prisma from '../config/db';
import { SeatingService } from './seatingService';
import { PredictiveService } from './predictiveService';

const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const OPENAI_REALTIME_URL = 'wss://api.openai.com/v1/realtime?model=gpt-4o-realtime-preview-2024-10-01';

export const handleVoiceStream = (twilioSocket: WebSocket) => {
  console.log('[Voice Agent] Twilio client connected to media stream.');

  let openAISocket: WebSocket | null = null;
  let streamSid: string | null = null;
  let defaultBranchId: string | null = null;

  // Fetch the first branch in the database as default for calls
  prisma.branch.findFirst().then((branch) => {
    if (branch) {
      defaultBranchId = branch.id;
      console.log(`[Voice Agent] Default branch for incoming calls: ${branch.name} (${branch.id})`);
    }
  }).catch(console.error);

  if (OPENAI_API_KEY) {
    // 1. Establish connection to OpenAI Realtime API
    console.log('[Voice Agent] Connecting to OpenAI Realtime API...');
    openAISocket = new WebSocket(OPENAI_REALTIME_URL, {
      headers: {
        Authorization: `Bearer ${OPENAI_API_KEY}`,
        'OpenAI-Beta': 'realtime=v1',
      },
    });

    openAISocket.on('open', () => {
      console.log('[Voice Agent] Connected to OpenAI Realtime API.');
      // Initialize OpenAI Realtime session configuration
      sendSessionUpdate();
    });

    openAISocket.on('message', async (data) => {
      try {
        const response = JSON.parse(data.toString());
        await handleOpenAIEvent(response);
      } catch (err) {
        console.error('[Voice Agent] Error processing OpenAI message:', err);
      }
    });

    openAISocket.on('close', (code, reason) => {
      console.log(`[Voice Agent] OpenAI socket closed: ${code} - ${reason.toString()}`);
      twilioSocket.close();
    });

    openAISocket.on('error', (err) => {
      console.error('[Voice Agent] OpenAI socket error:', err);
    });
  } else {
    // Sandbox / Mock Mode (If no OpenAI API key is configured)
    console.log('[Voice Agent] WARNING: OPENAI_API_KEY not found. Running in Simulator/Sandbox Mode.');
  }

  // 2. Handle incoming messages from Twilio
  twilioSocket.on('message', (data) => {
    try {
      const msg = JSON.parse(data.toString());

      switch (msg.event) {
        case 'start':
          streamSid = msg.start.streamSid;
          console.log(`[Voice Agent] Twilio stream started: ${streamSid}`);
          break;

        case 'media':
          // Relayer: Pipe G.711 mu-law audio packets directly to OpenAI Realtime API
          if (openAISocket && openAISocket.readyState === WebSocket.OPEN) {
            const openAIAudioEvent = {
              type: 'input_audio_buffer.append',
              audio: msg.media.payload, // base64 encoded audio
            };
            openAISocket.send(JSON.stringify(openAIAudioEvent));
          }
          break;

        case 'stop':
          console.log(`[Voice Agent] Twilio stream stopped: ${streamSid}`);
          if (openAISocket) {
            openAISocket.close();
          }
          break;
      }
    } catch (err) {
      console.error('[Voice Agent] Error processing Twilio message:', err);
    }
  });

  twilioSocket.on('close', () => {
    console.log('[Voice Agent] Twilio media stream socket closed.');
    if (openAISocket) {
      openAISocket.close();
    }
  });

  // Helper: Configure OpenAI Voice Session
  const sendSessionUpdate = () => {
    if (!openAISocket) return;

    const sessionUpdate = {
      type: 'session.update',
      session: {
        modalities: ['text', 'audio'],
        instructions: `
          You are a professional, friendly, and efficient AI receptionist for Bella Italia restaurant.
          Your voice name is "alloy".
          Your job is to greet guests, check table availability, create reservations, and cancel reservations.
          Be concise, polite, and speak naturally. Do not sound like a machine.
          Always request:
          - Guest Name
          - Phone Number
          - Party Size
          - Booking Date & Time
          Confirm details before booking.
        `,
        voice: 'alloy',
        input_audio_format: 'g711_ulaw',
        output_audio_format: 'g711_ulaw',
        tools: [
          {
            type: 'function',
            name: 'checkAvailability',
            description: 'Check if a table is available for a given date, time, and party size.',
            parameters: {
              type: 'object',
              properties: {
                date: { type: 'string', description: 'Date in YYYY-MM-DD format.' },
                time: { type: 'string', description: 'Time in HH:MM format (24-hour clock).' },
                partySize: { type: 'number', description: 'Number of guests.' },
              },
              required: ['date', 'time', 'partySize'],
            },
          },
          {
            type: 'function',
            name: 'createReservation',
            description: 'Create a reservation database entry for the customer.',
            parameters: {
              type: 'object',
              properties: {
                guestName: { type: 'string', description: 'Full name of the guest.' },
                guestPhone: { type: 'string', description: 'Phone number of the guest.' },
                partySize: { type: 'number', description: 'Number of guests.' },
                date: { type: 'string', description: 'Date of booking (YYYY-MM-DD).' },
                time: { type: 'string', description: 'Time of booking (HH:MM).' },
              },
              required: ['guestName', 'guestPhone', 'partySize', 'date', 'time'],
            },
          },
          {
            type: 'function',
            name: 'cancelReservation',
            description: 'Cancel an active reservation by customer phone number.',
            parameters: {
              type: 'object',
              properties: {
                guestPhone: { type: 'string', description: 'Phone number used for the reservation.' },
              },
              required: ['guestPhone'],
            },
          },
        ],
        tool_choice: 'auto',
      },
    };

    openAISocket.send(JSON.stringify(sessionUpdate));
    console.log('[Voice Agent] Sent session configuration to OpenAI Realtime.');
  };

  // Helper: Handle OpenAI incoming socket events
  const handleOpenAIEvent = async (event: any) => {
    switch (event.type) {
      case 'response.audio.delta':
        // Relayer: Stream G.711 mu-law audio payload from OpenAI back to Twilio
        if (twilioSocket.readyState === WebSocket.OPEN && streamSid) {
          const twilioAudioEvent = {
            event: 'media',
            streamSid: streamSid,
            media: {
              payload: event.delta, // base64 mu-law audio chunk
            },
          };
          twilioSocket.send(JSON.stringify(twilioAudioEvent));
        }
        break;

      case 'response.function_call_arguments.done':
        // Triggered when OpenAI finishes function calling arguments
        console.log(`[Voice Agent] AI requests tool execution: ${event.name}`, event.arguments);
        const args = JSON.parse(event.arguments);
        let output = {};

        try {
          if (event.name === 'checkAvailability') {
            output = await executeCheckAvailability(args.date, args.time, args.partySize);
          } else if (event.name === 'createReservation') {
            output = await executeCreateReservation(args.guestName, args.guestPhone, args.partySize, args.date, args.time);
          } else if (event.name === 'cancelReservation') {
            output = await executeCancelReservation(args.guestPhone);
          }
        } catch (err: any) {
          output = { success: false, error: err.message || 'Operation failed' };
        }

        // Return tool output to OpenAI to resume the conversation
        if (openAISocket && openAISocket.readyState === WebSocket.OPEN) {
          const toolOutputEvent = {
            type: 'conversation.item.create',
            item: {
              type: 'function_call_output',
              call_id: event.call_id,
              output: JSON.stringify(output),
            },
          };
          openAISocket.send(JSON.stringify(toolOutputEvent));

          // Nudge OpenAI to respond after tool returns output
          openAISocket.send(JSON.stringify({ type: 'response.create' }));
        }
        break;

      case 'error':
        console.error('[Voice Agent] OpenAI realtime event error:', event.error);
        break;
    }
  };

  // Tool 1: Check Availability
  const executeCheckAvailability = async (date: string, time: string, partySize: number) => {
    if (!defaultBranchId) return { available: false, message: 'Branch config loading. Please try again in a moment.' };

    const parsedDateTime = new Date(`${date}T${time}:00`);

    // Check if there is any table with enough capacity that is AVAILABLE
    const table = await prisma.table.findFirst({
      where: {
        branchId: defaultBranchId,
        status: 'AVAILABLE',
        capacity: { gte: Number(partySize) },
      },
      orderBy: { capacity: 'asc' },
    });

    if (table) {
      return {
        available: true,
        message: `Table "${table.name}" (Capacity: ${table.capacity}, Section: ${table.section}) is available.`,
      };
    } else {
      return {
        available: false,
        message: 'No suitable tables are available at this time. Suggest adding to the waitlist.',
      };
    }
  };

  // Tool 2: Create Reservation
  const executeCreateReservation = async (
    guestName: string,
    guestPhone: string,
    partySize: number,
    date: string,
    time: string
  ) => {
    if (!defaultBranchId) throw new Error('Default branch not configured');

    const reservationTime = new Date(`${date}T${time}:00`);

    // Auto-assign optimal table using SeatingService
    const table = await SeatingService.findOptimalTable(
      defaultBranchId,
      Number(partySize),
      reservationTime
    );

    // Calculate AI No-Show Risk using PredictiveService
    const { riskScore, noShowProbability } = await PredictiveService.calculateNoShowRisk({
      customerId: null,
      guestPhone,
      guestEmail: null,
      partySize: Number(partySize),
      reservationTime,
      specialRequests: 'Booked via AI Voice Receptionist',
    });

    const reservation = await prisma.reservation.create({
      data: {
        branchId: defaultBranchId,
        guestName,
        guestPhone,
        partySize: Number(partySize),
        reservationTime,
        status: table ? 'CONFIRMED' : 'PENDING',
        tableId: table?.id || null,
        durationMinutes: 90,
        riskScore,
        noShowProbability,
        specialRequests: 'Booked via AI Voice Receptionist',
      },
      include: { table: { select: { name: true } } },
    });

    // Mark table as RESERVED if assigned
    if (table) {
      await prisma.table.update({
        where: { id: table.id },
        data: { status: 'RESERVED' },
      });
    }

    // Trigger dashboard socket updates if available
    // Access express app instance socket.io using custom global/events if needed
    // Emit updates
    console.log(`[Voice Agent] Created booking for ${guestName} (ID: ${reservation.id}). Table: ${table?.name || 'None'}`);

    return {
      success: true,
      reservationId: reservation.id,
      status: reservation.status,
      assignedTable: table?.name || 'None',
      message: `Reservation confirmed for ${partySize} guests at ${date} ${time}.`,
    };
  };

  // Tool 3: Cancel Reservation
  const executeCancelReservation = async (guestPhone: string) => {
    const reservation = await prisma.reservation.findFirst({
      where: {
        guestPhone,
        status: { in: ['PENDING', 'CONFIRMED'] },
      },
      orderBy: { reservationTime: 'desc' },
    });

    if (!reservation) {
      return { success: false, message: 'No active reservations found for this phone number.' };
    }

    await prisma.reservation.update({
      where: { id: reservation.id },
      data: { status: 'CANCELLED' },
    });

    if (reservation.tableId) {
      await prisma.table.update({
        where: { id: reservation.tableId },
        data: { status: 'AVAILABLE' },
      });
    }

    console.log(`[Voice Agent] Cancelled booking for phone: ${guestPhone} (ID: ${reservation.id})`);

    return {
      success: true,
      message: 'Reservation cancelled successfully.',
    };
  };
};
