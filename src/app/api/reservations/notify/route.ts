import nodemailer from "nodemailer";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

type NotifyPayload = {
  event?: "created" | "confirmed" | "cancelled";
  carName: string;
  carBrand: string;
  clientName: string;
  clientPhone: string;
  clientEmail?: string | null;
  startDate: string;
  endDate: string;
  totalPrice: number;
  notes?: string | null;
};

function getTransport() {
  const host = process.env.EMAIL_HOST;
  const port = Number(process.env.EMAIL_PORT || "587");
  const user = process.env.EMAIL_USER;
  const pass = process.env.EMAIL_PASS;

  if (!host || !user || !pass) {
    throw new Error(
      "Missing EMAIL_HOST, EMAIL_USER, or EMAIL_PASS environment variables.",
    );
  }

  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: {
      user,
      pass,
    },
  });
}

function getWhatsAppConfig() {
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;

  if (!accessToken || !phoneNumberId) {
    return null;
  }

  return { accessToken, phoneNumberId };
}

function normalizeWhatsAppNumber(phone: string) {
  const digits = phone.replace(/\D/g, "");
  if (!digits) return "";

  if (digits.length === 8) {
    // Tunisian local number without country code
    return `216${digits}`;
  }

  if (digits.length === 9 && digits.startsWith("0")) {
    // Tunisian number with leading zero
    return `216${digits.slice(1)}`;
  }

  return digits;
}

async function sendWhatsAppMessage(to: string, body: string) {
  const config = getWhatsAppConfig();
  if (!config) {
    throw new Error(
      "Missing WhatsApp configuration. Set WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID.",
    );
  }

  const normalizedNumber = normalizeWhatsAppNumber(to);
  if (!normalizedNumber) {
    throw new Error("Invalid WhatsApp phone number.");
  }

  const response = await fetch(
    `https://graph.facebook.com/v17.0/${config.phoneNumberId}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: normalizedNumber,
        type: "text",
        text: {
          body,
        },
      }),
    },
  );

  if (!response.ok) {
    const errorText = await response.text();
    console.error("WhatsApp API response error:", response.status, errorText);
    throw new Error(`WhatsApp API request failed: ${response.status} ${errorText}`);
  }

  console.log("WhatsApp message sent to", normalizedNumber);
}

export async function POST(req: Request) {
  try {
    const payload = (await req.json()) as NotifyPayload;
    const event = payload.event || "created";

    if (
      !payload.carName ||
      !payload.carBrand ||
      !payload.clientName ||
      !payload.clientPhone ||
      !payload.startDate ||
      !payload.endDate ||
      typeof payload.totalPrice !== "number"
    ) {
      return NextResponse.json({ error: "Invalid payload." }, { status: 400 });
    }

    const notifyTo = process.env.NOTIFY_TO || process.env.EMAIL_USER;
    if (!notifyTo) {
      return NextResponse.json(
        { error: "Missing NOTIFY_TO or EMAIL_USER environment variable." },
        { status: 500 },
      );
    }

    const fromAddress = process.env.EMAIL_FROM || process.env.EMAIL_USER;
    const transporter = getTransport();

    const isConfirmed = event === "confirmed";
    const subject =
      event === "created"
        ? `Nouvelle réservation - ${payload.carBrand} ${payload.carName}`
        : event === "confirmed"
          ? `Réservation confirmée - ${payload.carBrand} ${payload.carName}`
          : `Réservation annulée - ${payload.carBrand} ${payload.carName}`;

    const adminTitle =
      event === "created"
        ? "Nouvelle réservation reçue"
        : event === "confirmed"
          ? "Réservation confirmée"
          : "Réservation annulée";

    const adminIntro =
      event === "created"
        ? "Une nouvelle réservation a été effectuée via le site."
        : event === "confirmed"
          ? "Une réservation a été confirmée depuis l'interface admin."
          : "Une réservation a été annulée depuis l'interface admin.";

    const customerSubject =
      event === "created"
        ? `Confirmation de demande - ${payload.carBrand} ${payload.carName}`
        : event === "confirmed"
          ? `Votre réservation est confirmée - ${payload.carBrand} ${payload.carName}`
          : `Votre réservation a été annulée - ${payload.carBrand} ${payload.carName}`;

    const customerTitle =
      event === "created"
        ? "Votre demande de réservation est bien reçue"
        : event === "confirmed"
          ? "Votre réservation est confirmée"
          : "Votre réservation a été annulée";

    const customerIntro =
      event === "created"
        ? `Merci ${payload.clientName}. Nous avons bien reçu votre demande pour <strong>${payload.carBrand} ${payload.carName}</strong>.`
        : event === "confirmed"
          ? `Bonjour ${payload.clientName}. Votre réservation pour <strong>${payload.carBrand} ${payload.carName}</strong> est confirmée.`
          : `Bonjour ${payload.clientName}. Votre réservation pour <strong>${payload.carBrand} ${payload.carName}</strong> a été annulée.`;

    if (event === "created") {
      const adminHtml = `
        <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #000000;">
          <h2 style="margin: 0 0 16px;">${adminTitle}</h2>
          <p style="margin: 0 0 12px;">${adminIntro}</p>
          <table cellpadding="0" cellspacing="0" style="border-collapse: collapse; width: 100%; max-width: 640px;">
            <tr><td style="padding: 8px 0; font-weight: bold; width: 180px;">Client</td><td>${payload.clientName}</td></tr>
            <tr><td style="padding: 8px 0; font-weight: bold;">Téléphone</td><td>${payload.clientPhone}</td></tr>
            <tr><td style="padding: 8px 0; font-weight: bold;">Email</td><td>${payload.clientEmail || "—"}</td></tr>
            <tr><td style="padding: 8px 0; font-weight: bold;">Véhicule</td><td>${payload.carBrand} ${payload.carName}</td></tr>
            <tr><td style="padding: 8px 0; font-weight: bold;">Début</td><td>${payload.startDate}</td></tr>
            <tr><td style="padding: 8px 0; font-weight: bold;">Fin</td><td>${payload.endDate}</td></tr>
            <tr><td style="padding: 8px 0; font-weight: bold;">Prix total</td><td>${payload.totalPrice} DT</td></tr>
            <tr><td style="padding: 8px 0; font-weight: bold;">Notes</td><td>${payload.notes || "—"}</td></tr>
          </table>
        </div>
      `;

      await transporter.sendMail({
        from: fromAddress,
        to: notifyTo,
        subject,
        html: adminHtml,
      });
    }

    if (payload.clientEmail) {
      const customerHtml = `
        <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #000000;">
          <h2 style="margin: 0 0 16px;">${customerTitle}</h2>
          <p style="margin: 0 0 12px;">${customerIntro}</p>
          <p style="margin: 0 0 12px;">Période: ${payload.startDate} au ${payload.endDate}</p>
          <p style="margin: 0 0 12px;">Prix estimé: ${payload.totalPrice} DT</p>
          <p style="margin: 0;">
            ${
              event === "created"
                ? "Notre équipe vous contactera rapidement pour confirmer la réservation."
                : isConfirmed
                  ? "Vous pouvez maintenant préparer votre arrivée et nous contacter si vous avez des questions."
                  : "Si vous souhaitez plus d'informations, vous pouvez répondre à cet email ou nous contacter directement."
            }
          </p>
        </div>
      `;

      await transporter.sendMail({
        from: fromAddress,
        to: payload.clientEmail,
        subject: customerSubject,
        html: customerHtml,
      });
    }

    let whatsappSent = false;
    let whatsappErrorMessage: string | null = null;

    if (event === "created" && payload.clientPhone) {
      const whatsappText = `Bonjour ${payload.clientName},\n\nVotre demande de réservation pour ${payload.carBrand} ${payload.carName} du ${payload.startDate} au ${payload.endDate} a bien été reçue.\nPrix estimé: ${payload.totalPrice} DT.\n${payload.notes ? `Notes: ${payload.notes}.\n` : ""}Notre équipe vous contactera rapidement pour confirmer votre réservation.`;

      try {
        await sendWhatsAppMessage(payload.clientPhone, whatsappText);
        whatsappSent = true;
      } catch (whatsappError) {
        whatsappErrorMessage = whatsappError instanceof Error ? whatsappError.message : String(whatsappError);
        console.error("WhatsApp notification failed:", whatsappError);
      }
    }

    return NextResponse.json({ ok: true, whatsappSent, whatsappError: whatsappErrorMessage });
  } catch (error) {
    console.error("Reservation notify failed:", error);
    return NextResponse.json(
      { error: "Failed to send notification email." },
      { status: 500 },
    );
  }
}
