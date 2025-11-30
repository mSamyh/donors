# Mailgun OTP Email Integration

## Date
November 25, 2025

## Service
**Mailgun** - Free transactional email service

## Configuration
- **API Endpoint**: https://api.mailgun.net/v3/sandboxXXX.mailgun.org/messages
- **Auth Method**: Basic Auth (API key)
- **Cost**: FREE - 100 emails/day
- **Status**: ✅ Active and configured

## How It Works
1. User registers with email address
2. OTP generated (6 digits, 5-minute expiry)
3. Mailgun sends HTML formatted OTP email
4. User receives OTP within seconds
5. User enters OTP to verify email

## Features
- ✅ No activation delays (unlike Brevo)
- ✅ Works immediately after signup
- ✅ 100 free emails/day (sufficient for testing/small scale)
- ✅ Professional HTML email templates
- ✅ Reliable delivery
- ✅ Sandbox domain included

## Testing OTP
1. Go to registration page
2. Enter any email address
3. OTP arrives within seconds
4. Enter OTP to verify
5. Profile created successfully

## Advantages over other services
| Service | Cost | Setup | Status |
|---------|------|-------|--------|
| **Mailgun** | FREE 100/day | Instant | ✅ Active |
| Resend | FREE (limited) | Instant | Testing mode only |
| Brevo | FREE 300/day | Requires activation | Pending |
| SendGrid | FREE 100/day | Quick | Alternative |

## Database Function
- Updated `send_otp_email()` to use Mailgun REST API
- Uses Basic Auth with API key
- Sends via form-urlencoded POST request
- Status 200 indicates successful send

## Upgrade Path
When you need more than 100 emails/day:
- Mailgun paid plans start at $0.50/1000 emails
- Or switch to Brevo once activated (300/day free)
