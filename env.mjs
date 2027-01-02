import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

export const env = createEnv({
  server: {
    // PRISMA
    DATABASE_URL: z.string().url(),

    // MISC
    NODE_ENV: z.enum(["development", "production", "test"]),

    // SEO
    INDEXNOW_API_KEY: z.string().min(8).optional(),

    // PI NETWORK
    PI_PLATFORM_API_URL: z.string().url(),
    PI_EXPLORER_LINK: z.string().url(),
    PI_API_KEY: z.string().min(1),
    PI_SECRET_KEY: z.string().min(1),
    PI_VALIDATION_KEY: z.string().min(1),
    PI_NOTIFICATIONS_ENABLED: z
      .enum(["true", "false"])
      .optional()
      .default("false"),
    PI_ADS_ENABLED: z.enum(["true", "false"]).default("false"),

    // AUTH
    ADMIN_USERNAMES: z.string().optional(),
    AUTH_SESSION_SECRET: z.string().trim().min(16).optional(),

    // TELEGRAM
    TELEGRAM_BOT_TOKEN: z.string().min(1),
    TELEGRAM_PUBLIC_CHANNEL: z.string().min(1),
    TELEGRAM_PRIVATE_CHANNEL: z.string().min(1),

    // UPLOADTHING
    UPLOADTHING_TOKEN: z.string().min(1),

    // AI PROVIDER
    AI_PROVIDER: z.string().optional(),
    NANOGPT_API_KEY: z.string().optional(),
    NANOGPT_BASE_URL: z.string().optional(),
    AI_CHAT_MODEL: z.string().optional(),
    AI_RECOMMENDATION_MODEL: z.string().optional(),
    AI_VISION_MODEL: z.string().optional(),
    AI_VISION_FALLBACK_MODEL: z.string().optional(),

    // OPENROUTER
    OPENROUTER_API_KEY: z.string().optional(),
    OPENROUTER_CHAT_MODEL: z.string().optional(),
    OPENROUTER_RECOMMENDATION_MODEL: z.string().optional(),
    OPENROUTER_VISION_MODEL: z.string().optional(),
    OPENROUTER_VISION_FALLBACK_MODEL: z.string().optional(),

    // PINECONE
    PINECONE_API_KEY: z.string().min(1),
    PINECONE_INDEX: z.string().min(1),
    PINECONE_NAMESPACE: z.string().optional(),

    // LOCATIONIQ
    LOCATIONIQ_ACCESS_TOKEN: z.string().min(1),

    // UNSPLASH
    UNSPLASH_ACCESS_KEY: z.string().min(1),

    // CLOUDINARY
    CLOUDINARY_API_SECRET: z.string().min(1),
  },
  client: {
    NEXT_PUBLIC_APP_URL: z.string().url(),
    NEXT_PUBLIC_SITE_ENV: z.enum(["production", "staging"]).optional(),

    //PINETWORK
    NEXT_PUBLIC_PINET_URL: z.string().url(),
    NEXT_PUBLIC_WALLET_ADDRESS: z.string().min(1),
    NEXT_PUBLIC_PI_SIGN_IN_CLIENT_ID: z.string().min(1).optional(),
    NEXT_PUBLIC_PI_NOTIFICATIONS_ENABLED: z
      .enum(["true", "false"])
      .optional()
      .default("false"),
    NEXT_PUBLIC_PI_ADS_ENABLED: z.enum(["true", "false"]).default("false"),

    // TELEGRAM
    NEXT_PUBLIC_TELEGRAM_GROUP: z.string().min(1),

    // CLOUDINARY
    NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME: z.string().min(1),
    NEXT_PUBLIC_CLOUDINARY_API_KEY: z.string().min(1),

    // GOOGLE ADSENSE
    NEXT_PUBLIC_GOOGLE_ADSENSE_CLIENT_ID: z.string().min(1),
  },
  runtimeEnv: {
    DATABASE_URL: process.env.DATABASE_URL,
    TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN,
    TELEGRAM_PUBLIC_CHANNEL: process.env.TELEGRAM_PUBLIC_CHANNEL,
    TELEGRAM_PRIVATE_CHANNEL: process.env.TELEGRAM_PRIVATE_CHANNEL,
    NEXT_PUBLIC_TELEGRAM_GROUP: process.env.NEXT_PUBLIC_TELEGRAM_GROUP,
    NODE_ENV: process.env.NODE_ENV,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_SITE_ENV: process.env.NEXT_PUBLIC_SITE_ENV,

    // SEO
    INDEXNOW_API_KEY: process.env.INDEXNOW_API_KEY,

    // PI NETWORK
    PI_PLATFORM_API_URL: process.env.PI_PLATFORM_API_URL,
    PI_API_KEY: process.env.PI_API_KEY,
    PI_EXPLORER_LINK: process.env.PI_EXPLORER_LINK,
    NEXT_PUBLIC_PINET_URL: process.env.NEXT_PUBLIC_PINET_URL,
    PI_SECRET_KEY: process.env.PI_SECRET_KEY,
    PI_VALIDATION_KEY: process.env.PI_VALIDATION_KEY,
    PI_NOTIFICATIONS_ENABLED: process.env.PI_NOTIFICATIONS_ENABLED,
    PI_ADS_ENABLED: process.env.PI_ADS_ENABLED,
    NEXT_PUBLIC_WALLET_ADDRESS: process.env.NEXT_PUBLIC_WALLET_ADDRESS,
    NEXT_PUBLIC_PI_SIGN_IN_CLIENT_ID:
      process.env.NEXT_PUBLIC_PI_SIGN_IN_CLIENT_ID,
    NEXT_PUBLIC_PI_NOTIFICATIONS_ENABLED:
      process.env.NEXT_PUBLIC_PI_NOTIFICATIONS_ENABLED,
    NEXT_PUBLIC_PI_ADS_ENABLED:
      process.env.NEXT_PUBLIC_PI_ADS_ENABLED,

    // AUTH
    ADMIN_USERNAMES: process.env.ADMIN_USERNAMES,
    AUTH_SESSION_SECRET: process.env.AUTH_SESSION_SECRET,

    // UPLOADTHING
    UPLOADTHING_TOKEN: process.env.UPLOADTHING_TOKEN,

    // AI PROVIDER
    AI_PROVIDER: process.env.AI_PROVIDER,
    NANOGPT_API_KEY: process.env.NANOGPT_API_KEY,
    NANOGPT_BASE_URL: process.env.NANOGPT_BASE_URL,
    AI_CHAT_MODEL: process.env.AI_CHAT_MODEL,
    AI_RECOMMENDATION_MODEL: process.env.AI_RECOMMENDATION_MODEL,
    AI_VISION_MODEL: process.env.AI_VISION_MODEL,
    AI_VISION_FALLBACK_MODEL: process.env.AI_VISION_FALLBACK_MODEL,

    // OPENROUTER
    OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,
    OPENROUTER_CHAT_MODEL: process.env.OPENROUTER_CHAT_MODEL,
    OPENROUTER_RECOMMENDATION_MODEL:
      process.env.OPENROUTER_RECOMMENDATION_MODEL,
    OPENROUTER_VISION_MODEL: process.env.OPENROUTER_VISION_MODEL,
    OPENROUTER_VISION_FALLBACK_MODEL:
      process.env.OPENROUTER_VISION_FALLBACK_MODEL,

    // PINECONE
    PINECONE_API_KEY: process.env.PINECONE_API_KEY,
    PINECONE_INDEX: process.env.PINECONE_INDEX,
    PINECONE_NAMESPACE: process.env.PINECONE_NAMESPACE,

    //LOCATIONIQ
    LOCATIONIQ_ACCESS_TOKEN: process.env.LOCATIONIQ_ACCESS_TOKEN,

    //UNSPLASH
    UNSPLASH_ACCESS_KEY: process.env.UNSPLASH_ACCESS_KEY,

    //CLOUDINARY
    NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME:
      process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME,
    NEXT_PUBLIC_CLOUDINARY_API_KEY: process.env.NEXT_PUBLIC_CLOUDINARY_API_KEY,
    CLOUDINARY_API_SECRET: process.env.CLOUDINARY_API_SECRET,

    //GOOGLE ADSENSE
    NEXT_PUBLIC_GOOGLE_ADSENSE_CLIENT_ID:
      process.env.NEXT_PUBLIC_GOOGLE_ADSENSE_CLIENT_ID,
  },
});
