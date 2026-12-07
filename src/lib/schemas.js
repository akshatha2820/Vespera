import { z } from 'zod';

export const EmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Enter a valid email address.');

export const IndianPhoneSchema = z
  .string()
  .trim()
  .regex(/^(\+91[\s-]?)?[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number.');

export const IndianPincodeSchema = z
  .string()
  .trim()
  .regex(/^[1-9][0-9]{5}$/, 'Enter a valid 6-digit Indian PIN code.');

export const OptionalGstinSchema = z
  .string()
  .trim()
  .toUpperCase()
  .refine(
    (val) => !val || /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(val),
    'Enter a valid 15-character GSTIN.',
  );

export const NewsletterSchema = z.object({
  email: EmailSchema,
  consent: z.literal(true, {
    errorMap: () => ({ message: 'Please confirm permission to receive updates.' }),
  }),
});

export const CartLineSchema = z.object({
  variant_id: z.string().uuid(),
  quantity: z.number().int().min(1).max(20),
});

export const CustomerProfileSchema = z.object({
  full_name: z.string().trim().min(2, 'Enter your full name.').max(120),
  phone: IndianPhoneSchema.or(z.literal('')).optional(),
  gstin: OptionalGstinSchema.optional(),
});

export const AddressSchema = z.object({
  label: z.string().trim().max(40).optional(),
  recipient_name: z.string().trim().min(2, 'Recipient name is required.').max(120),
  phone: IndianPhoneSchema,
  address_line1: z
    .string()
    .trim()
    .min(1, 'House / street address is required.')
    .min(3, 'House / street address must be at least 3 characters.')
    .max(200),
  address_line2: z.string().trim().max(200).optional(),
  landmark: z.string().trim().max(120).optional(),
  city: z.string().trim().min(2, 'City is required.').max(80),
  state: z.string().trim().min(2, 'Select a state or union territory.'),
  pincode: IndianPincodeSchema,
  is_default: z.boolean().optional(),
});

export const TrackOrderSchema = z.object({
  order_number: z.string().trim().min(4, 'Enter your Vespera order number.'),
  token: z.string().trim().min(12, 'Enter the secure tracking token from your order confirmation.'),
});

export const ReviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  longevity_rating: z.number().int().min(1).max(5).nullable().optional(),
  sillage_rating: z.number().int().min(1).max(5).nullable().optional(),
  note_accuracy_rating: z.number().int().min(1).max(5).nullable().optional(),
  title: z.string().trim().max(120).optional(),
  body: z.string().trim().min(10, 'Write at least 10 characters for your review.').max(1500),
});

export const StaffPhoneOptionalSchema = z
  .string()
  .trim()
  .refine((val) => !val || /^\+?[0-9\s-]{8,16}$/.test(val), 'Enter a valid phone number.');

export const StaffLinkSchema = z.object({
  full_name: z.string().trim().min(2, 'Enter the staff member full name.').max(120),
  email: EmailSchema,
  phone: StaffPhoneOptionalSchema.optional(),
  role_id: z.string().uuid('Select a staff role.'),
  notes: z.string().trim().max(300).optional(),
});

export const StaffProfileEditSchema = z.object({
  full_name: z.string().trim().min(2, 'Full name must be at least 2 characters.').max(120),
  phone: StaffPhoneOptionalSchema.optional(),
});

export const StaffOverrideSchema = z.object({
  resource: z.string().trim().min(1, 'Select a resource.'),
  action: z.enum(['view', 'create', 'edit', 'delete', 'approve', 'export', 'manage_settings']),
  granted: z.boolean().nullable(),
  reason: z.string().trim().min(3, 'Enter an audit reason (at least 3 characters).').max(240),
  expires_at: z.string().optional(),
});
