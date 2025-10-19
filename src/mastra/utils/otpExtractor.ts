import type { IMastraLogger } from "@mastra/core/logger";

// OTP regex patterns for different platforms
const OTP_PATTERNS = {
  instagram: [
    /Instagram.*?(\d{6})/i,
    /confirmation code.*?(\d{6})/i,
    /(?:is|code|otp).*?(\d{6})/i,
    /(\d{6}).*?instagram/i,
  ],
  facebook: [
    /Facebook.*?(\d{6})/i,
    /confirmation code.*?(\d{6})/i,
    /(?:is|code|otp).*?(\d{6})/i,
    /(\d{6}).*?facebook/i,
  ],
  twitter: [
    /Twitter.*?(\d{6})/i,
    /X\.com.*?(\d{6})/i,
    /verification code.*?(\d{6})/i,
    /(?:is|code|otp).*?(\d{6})/i,
    /(\d{6}).*?(?:twitter|x\.com)/i,
  ],
  tiktok: [
    /TikTok.*?(\d{6})/i,
    /verification code.*?(\d{6})/i,
    /(?:is|code|otp).*?(\d{6})/i,
    /(\d{6}).*?tiktok/i,
  ],
  whatsapp: [
    /WhatsApp.*?(\d{6})/i,
    /verification code.*?(\d{6})/i,
    /(?:is|code|otp).*?(\d{6})/i,
    /(\d{6}).*?whatsapp/i,
  ],
  linkedin: [
    /LinkedIn.*?(\d{6})/i,
    /verification code.*?(\d{6})/i,
    /(?:is|code|otp).*?(\d{6})/i,
    /(\d{6}).*?linkedin/i,
  ],
  // Generic pattern for any 6-digit code
  generic: [
    /(?:code|otp|verification).*?(\d{6})/i,
    /(\d{6}).*?(?:code|otp|verification)/i,
    /\b(\d{6})\b/,
  ],
};

export type Platform = 'instagram' | 'facebook' | 'twitter' | 'tiktok' | 'whatsapp' | 'linkedin';

/**
 * Extract OTP code from email text based on platform
 */
export function extractOTP(
  text: string, 
  platform: Platform,
  logger?: IMastraLogger
): string | null {
  logger?.info('🔍 [OTPExtractor] Extracting OTP', { 
    platform, 
    textLength: text.length 
  });

  // Try platform-specific patterns first
  const platformPatterns = OTP_PATTERNS[platform] || [];
  
  for (const pattern of platformPatterns) {
    const match = text.match(pattern);
    if (match && match[1]) {
      const otp = match[1];
      logger?.info('✅ [OTPExtractor] OTP found with platform pattern', { 
        platform, 
        otp,
        pattern: pattern.toString()
      });
      return otp;
    }
  }

  // If no platform-specific match, try generic patterns
  logger?.info('📝 [OTPExtractor] Trying generic patterns', { platform });
  
  for (const pattern of OTP_PATTERNS.generic) {
    const match = text.match(pattern);
    if (match && match[1]) {
      const otp = match[1];
      logger?.info('✅ [OTPExtractor] OTP found with generic pattern', { 
        platform, 
        otp,
        pattern: pattern.toString()
      });
      return otp;
    }
  }

  logger?.info('❌ [OTPExtractor] No OTP found', { platform });
  return null;
}

/**
 * Extract OTP from email subject and body
 */
export function extractOTPFromEmail(
  subject: string,
  body: string,
  platform: Platform,
  logger?: IMastraLogger
): string | null {
  logger?.info('📧 [OTPExtractor] Extracting from email', { 
    platform,
    subjectLength: subject.length,
    bodyLength: body.length
  });

  // Try subject first (often contains OTP)
  const subjectOTP = extractOTP(subject, platform, logger);
  if (subjectOTP) {
    logger?.info('✅ [OTPExtractor] Found in subject', { otp: subjectOTP });
    return subjectOTP;
  }

  // Then try body
  const bodyOTP = extractOTP(body, platform, logger);
  if (bodyOTP) {
    logger?.info('✅ [OTPExtractor] Found in body', { otp: bodyOTP });
    return bodyOTP;
  }

  return null;
}

/**
 * Validate if extracted code looks like a valid OTP
 */
export function isValidOTP(code: string): boolean {
  // Must be exactly 6 digits
  return /^\d{6}$/.test(code);
}

/**
 * Get platform display name
 */
export function getPlatformDisplayName(platform: Platform): string {
  const names: Record<Platform, string> = {
    instagram: 'Instagram',
    facebook: 'Facebook',
    twitter: 'Twitter/X',
    tiktok: 'TikTok',
    whatsapp: 'WhatsApp',
    linkedin: 'LinkedIn',
  };
  return names[platform] || platform;
}
