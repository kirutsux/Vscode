require("dotenv").config();
const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");
const nodemailer = require("nodemailer");
const stripe = require("stripe")(process.env.STRIPE_SECRET_KEY);
const OpenAI = require("openai");

const app = express();

// --- Middleware ---
app.use(cors());
app.use(express.json()); // ensure JSON bodies are parsed

// --- Nodemailer setup ---
const transporter = nodemailer.createTransport({
  host: "smtp.gmail.com",
  port: 465,
  secure: true,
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

// --- Route: Send Email ---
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

// --- Route: Stripe Payment ---
app.post("/create-payment-intent", async (req, res) => {
  try {
    const { amount } = req.body;
    if (!amount) return res.status(400).json({ message: "Missing amount" });

    const paymentIntent = await stripe.paymentIntents.create({
      amount: amount * 100,
      currency: "php",
    });

    res.json({ clientSecret: paymentIntent.client_secret });
  } catch (err) {
    console.error("Stripe payment error:", err);
    res.status(500).json({ message: err.message });
  }
});

// --- Load FAQs ---
function loadFAQ(moduleName) {
  try {
    const filePath = path.join(__dirname, "data", `${moduleName}.json`);
    const data = fs.readFileSync(filePath);
    return JSON.parse(data);
  } catch (err) {
    console.error("Error reading FAQ file:", err);
    return [];
  }
}

// --- Route: Get FAQs ---
app.get("/faq/:module", (req, res) => {
  const moduleName = req.params.module.toLowerCase();
  const validModules = ["smr", "opms", "cnc", "hwm", "pco", "crs", "service_provider"];

  if (!validModules.includes(moduleName)) {
    return res.status(400).json({ message: "Invalid module name." });
  }

  const faqs = loadFAQ(moduleName);
  res.json(faqs);
});

// --- AI FAQ Assistant ---
const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

app.post("/ask", async (req, res) => {
  console.log("Incoming request body:", req.body);
  console.log("Raw body:", req.body); // <-- add this

  const { question, module } = req.body || {};
  if (!question || !module) {
    console.error("Missing question or module in request");
    return res.status(400).json({ message: "Missing question or module." });
  }

  try {
    const faqs = loadFAQ(module);
    if (!faqs.length) {
      return res.status(404).json({ message: `No FAQ found for module "${module}"` });
    }

    const context = faqs.map(f => `Q: ${f.question}\nA: ${f.answer}`).join("\n\n");

    const completion = await client.chat.completions.create({
      model: "gpt-3.5-turbo",
      messages: [
        { role: "system", content: "You are EnviroTrack’s helpful AI FAQ Assistant. Answer concisely using the provided FAQ context." },
        { role: "user", content: `FAQ Context:\n${context}\n\nAnswer this question using ONLY the above context:\n${question}` }
      ],
      temperature: 0.2,
      max_tokens: 300,
    });

    const answer = completion.choices?.[0]?.message?.content || "No answer generated";
    res.json({ answer });
  } catch (err) {
    console.error("AI error:", err.response?.data || err.message || err);
    res.status(500).json({ message: "AI assistant error" });
  }
});

// --- Start server ---
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`✅ Server running on http://localhost:${PORT}`));