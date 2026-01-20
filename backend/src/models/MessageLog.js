import mongoose from 'mongoose';

const messageLogSchema = new mongoose.Schema(
  {
    invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', required: true },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true },
    messageType: { 
      type: String, 
      enum: ['purchase_confirmation', 'payment_reminder'], 
      required: true 
    },
    channel: { 
      type: String, 
      enum: ['sms', 'whatsapp'], 
      required: true 
    },
    phoneNumber: { type: String, required: true },
    message: { type: String, required: true },
    status: { 
      type: String, 
      enum: ['sent', 'failed', 'pending'], 
      default: 'pending' 
    },
    sentAt: { type: Date, default: Date.now },
    error: String
  },
  { timestamps: true }
);

const MessageLog = mongoose.model('MessageLog', messageLogSchema);
export default MessageLog;




