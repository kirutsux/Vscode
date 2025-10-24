require("dotenv").config();
const express = require("express");
const cors = require("cors");
const nodemailer = require("nodemailer");
const stripe = require("stripe")(process.env.STRIPE_SECRET_KEY); // Stripe secret key from .env

const app = express();
app.use(cors());
app.use(express.json());

// --- Nodemailer setup ---
const transporter = nodemailer.createTransport({
  host: "smtp.gmail.com",
  port: 465,
  secure: true, // true = 465, false = 587
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

// Verify SMTP connection
transporter.verify((err, success) => {
  if (err) console.error("SMTP verify error:", err);
  else console.log("SMTP server is ready to take messages");
});

// Send email route
app.post("/send-email", async (req, res) => {
  try {
    const { to, subject, text, html } = req.body;
    if (!to || !subject || (!text && !html)) {
      return res.status(400).json({ message: "Missing required fields" });
    }

    const info = await transporter.sendMail({
      from: `"EnviroTrack" <${process.env.SMTP_USER}>`,
      to,
      subject,
      text,
      html,
    });

    res.json({ message: "Email sent", id: info.messageId });
  } catch (err) {
    console.error("send-email error:", err);
    res.status(500).json({ message: "Error sending email" });
  }
});

// --- Stripe test payment route ---
app.post("/create-payment-intent", async (req, res) => {
  try {
    const { amount } = req.body; // amount in PHP
const paymentIntent = await stripe.paymentIntents.create({
  amount: amount * 100, // convert PHP -> centavos
  currency: 'php',
});


    res.json({ clientSecret: paymentIntent.client_secret });
  } catch (err) {
    console.error("Stripe payment error:", err);
    res.status(500).json({ message: err.message });
  }
});

// Start server
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));