require("dotenv").config();

const express = require("express");
const path = require("path");
const fs = require("fs");
const {
  Client, GatewayIntentBits, EmbedBuilder, ActionRowBuilder,
  ButtonBuilder, ButtonStyle, Events, PermissionsBitField
} = require("discord.js");

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, "data");
const DATA_FILE = path.join(DATA_DIR, "applications.json");
fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(DATA_FILE)) fs.writeFileSync(DATA_FILE, "[]", "utf8");

app.use(express.json({ limit: "30kb" }));
app.use(express.static(path.join(__dirname, "public")));

function readApplications() {
  try { return JSON.parse(fs.readFileSync(DATA_FILE, "utf8")); }
  catch { return []; }
}
function writeApplications(items) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(items, null, 2), "utf8");
}

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

app.post("/api/applications", async (req, res) => {
  try {
    const { fullName, discordName, discordId, category, age, reason } = req.body || {};
    if (![fullName, discordName, discordId, category, age, reason].every(v => String(v || "").trim())) {
      return res.status(400).json({ error: "فضلاً أكمل جميع الحقول." });
    }
    if (!/^\d{17,20}$/.test(String(discordId).trim())) {
      return res.status(400).json({ error: "اكتب Discord User ID صحيحاً (17 إلى 20 رقم)." });
    }
    if (String(reason).length > 1200 || String(fullName).length > 80) {
      return res.status(400).json({ error: "تجاوز أحد الحقول الحد المسموح." });
    }
    if (!client.isReady()) return res.status(503).json({ error: "البوت غير متصل حالياً، حاول لاحقاً." });

    const channel = await client.channels.fetch(process.env.DISCORD_APPLICATION_CHANNEL_ID);
    if (!channel || !channel.isTextBased()) {
      return res.status(500).json({ error: "تعذر العثور على روم التقديم. راجع الإعدادات." });
    }

    const id = `BRQ-${Date.now().toString(36).toUpperCase()}`;
    const item = {
      id, fullName: String(fullName).trim(), discordName: String(discordName).trim(),
      discordId: String(discordId).trim(), category: String(category).trim(),
      age: String(age).trim(), reason: String(reason).trim(),
      status: "قيد المراجعة", createdAt: new Date().toISOString()
    };

    const embed = new EmbedBuilder()
      .setColor(0x168BFF)
      .setTitle("⚡ طلب تقديم جديد | البرق")
      .setDescription(`**رقم الطلب:** ${id}\n**القسم:** ${item.category}\n**الاسم:** ${item.fullName}\n**Discord:** ${item.discordName}\n**Discord ID:** ${item.discordId}\n**العمر:** ${item.age}\n\n**سبب التقديم:**\n${item.reason}`)
      .setFooter({ text: "نظام تقديم البرق • ينتظر قرار الإدارة" })
      .setTimestamp();

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`accept:${id}`).setLabel("قبول").setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`reject:${id}`).setLabel("رفض").setStyle(ButtonStyle.Danger)
    );

    const message = await channel.send({ embeds: [embed], components: [row] });
    item.messageId = message.id;
    item.channelId = channel.id;
    const all = readApplications();
    all.push(item);
    writeApplications(all);
    return res.json({ ok: true, id });
  } catch (err) {
    console.error("Application error:", err);
    return res.status(500).json({ error: "صار خطأ أثناء إرسال الطلب. راجع إعدادات البوت." });
  }
});

client.on(Events.InteractionCreate, async interaction => {
  if (!interaction.isButton()) return;
  const [action, applicationId] = interaction.customId.split(":");
  if (!["accept", "reject"].includes(action)) return;

  const reviewerRole = process.env.DISCORD_REVIEWER_ROLE_ID;
  const isAdmin = interaction.memberPermissions?.has(PermissionsBitField.Flags.Administrator);
  const hasReviewerRole = reviewerRole && interaction.member?.roles?.cache?.has(reviewerRole);
  if (!isAdmin && !hasReviewerRole) {
    return interaction.reply({ content: "هذا الزر مخصص لفريق مراجعة التقديمات.", ephemeral: true });
  }

  const items = readApplications();
  const item = items.find(x => x.id === applicationId);
  if (!item) return interaction.reply({ content: "لم يتم العثور على الطلب.", ephemeral: true });
  if (item.status !== "قيد المراجعة") {
    return interaction.reply({ content: `تم اتخاذ قرار على الطلب مسبقاً: ${item.status}`, ephemeral: true });
  }

  item.status = action === "accept" ? "مقبول" : "مرفوض";
  item.reviewedBy = interaction.user.tag;
  item.reviewedAt = new Date().toISOString();
  writeApplications(items);

  const invite = process.env.DISCORD_INVITE_URL;
  let dmText = action === "accept"
    ? `مبروك! تم قبول طلبك في **البرق ⚡**.${invite ? `\nرابط دخول السيرفر: ${invite}` : "\nتواصل مع الإدارة للحصول على رابط السيرفر."}`
    : "نشكرك على تقديمك في **البرق ⚡**. نعتذر، لم يتم قبول طلبك هذه المرة.";

  let dmStatus = "تعذر إرسال رسالة خاصة للمتقدم.";
  try {
    const user = await client.users.fetch(item.discordId);
    await user.send(dmText);
    dmStatus = "تم إرسال النتيجة للمتقدم بالخاص.";
  } catch {}

  const updatedEmbed = EmbedBuilder.from(interaction.message.embeds[0])
    .setColor(action === "accept" ? 0x20B26B : 0xD94343)
    .addFields(
      { name: "القرار", value: item.status, inline: true },
      { name: "بواسطة", value: interaction.user.tag, inline: true }
    );
  const disabledRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`done:${applicationId}`).setLabel(item.status).setStyle(action === "accept" ? ButtonStyle.Success : ButtonStyle.Danger).setDisabled(true)
  );
  await interaction.update({ embeds: [updatedEmbed], components: [disabledRow] });
  await interaction.followUp({ content: `تم تحديث الطلب. ${dmStatus}`, ephemeral: true });
});

client.once(Events.ClientReady, c => console.log(`Discord bot ready: ${c.user.tag}`));

const token = (process.env.DISCORD_BOT_TOKEN || "").trim();
console.log("token exists:", !!token, "| length:", token.length, "| dots:", token.split(".").length - 1);

client.login(token).catch(err => {
  console.error("Discord login failed:", err.message);
});

app.listen(PORT, () => console.log(`Albarq website running on http://localhost:${PORT}`));
