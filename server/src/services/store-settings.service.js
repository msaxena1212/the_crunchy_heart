/*
| Store-wide business settings kept in store_settings (key 'business').
| FSSAI licence, GSTIN, registered legal entity, registered address and the
| grievance officer contact, all managed from the admin portal and shown on the storefront.
*/
import { query } from '../db/pool.js';

const KEY = 'business';
// An FSSAI licence / registration number is 14 digits.
const FSSAI_PATTERN = /^\d{14}$/;
// GSTIN: 2-digit state code, 10-char PAN, entity digit, 'Z', checksum.
const GSTIN_PATTERN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const DEFAULTS = {
    legal_entity_name: 'The Crunchy Heart',
    registered_address: 'Uttar Pradesh',
    grievance_officer_email: 'hello@thecrunchyheart.com',
};

async function loadBusiness() {
    const res = await query(`SELECT setting_value FROM store_settings WHERE setting_key = $1 LIMIT 1`, [KEY]);
    return res.rows[0]?.setting_value || {};
}

function toPublic(business) {
    return {
        fssaiLicenseNumber: business.fssai_license_number || null,
        gstin: business.gstin || null,
        legalEntityName: business.legal_entity_name || DEFAULTS.legal_entity_name,
        registeredAddress: business.registered_address || DEFAULTS.registered_address,
        grievanceOfficerEmail: business.grievance_officer_email || DEFAULTS.grievance_officer_email,
        claims: Array.isArray(business.claims) ? business.claims : [],
    };
}

/** Marketing claims and the evidence behind each (lab report, GI authorised-user certificate, etc.). */
function normaliseClaims(list) {
    if (!Array.isArray(list)) throw invalid('Claims must be a list.', 'INVALID_CLAIMS');
    if (list.length > 30) throw invalid('At most 30 claims.', 'INVALID_CLAIMS');
    return list.map((c, i) => {
        const claim = String(c?.claim ?? '').trim().slice(0, 150);
        const evidence = String(c?.evidence ?? '').trim().slice(0, 1000);
        const documentUrl = String(c?.documentUrl ?? '').trim().slice(0, 500);
        if (!claim) throw invalid(`Claim ${i + 1} needs a title.`, 'INVALID_CLAIMS');
        if (documentUrl && !/^(https:\/\/|\/media\/)/.test(documentUrl)) {
            throw invalid(`Claim ${i + 1}: document link must start with https:// or /media/.`, 'INVALID_CLAIMS');
        }
        return { claim, evidence, documentUrl: documentUrl || null, verified: c?.verified === true };
    });
}

function invalid(message, code) {
    const error = new Error(message);
    error.statusCode = 400;
    error.code = code;
    return error;
}

/** Public, non-sensitive store info shown on the storefront. */
export async function getPublicStoreInfo() {
    const info = toPublic(await loadBusiness());
    // Only claims the owner has marked verified (evidence on file) are published.
    return { ...info, claims: info.claims.filter(c => c.verified).map(({ verified, ...c }) => c) };
}

export async function getBusinessSettings() {
    return toPublic(await loadBusiness());
}

/** Updates only the fields present in `input`; an empty string clears a field (falls back to the default where one exists). */
export async function updateBusinessSettings(input = {}) {
    const business = await loadBusiness();
    const next = { ...business };

    if (input.fssaiLicenseNumber !== undefined) {
        const raw = String(input.fssaiLicenseNumber ?? '').replace(/\s+/g, '');
        if (raw && !FSSAI_PATTERN.test(raw)) throw invalid('FSSAI licence number must be exactly 14 digits.', 'INVALID_FSSAI_NUMBER');
        next.fssai_license_number = raw || null;
    }
    if (input.gstin !== undefined) {
        const raw = String(input.gstin ?? '').replace(/\s+/g, '').toUpperCase();
        if (raw && !GSTIN_PATTERN.test(raw)) throw invalid('GSTIN must be a valid 15-character GST number (e.g. 09ABCDE1234F1Z5).', 'INVALID_GSTIN');
        next.gstin = raw || null;
    }
    if (input.legalEntityName !== undefined) {
        next.legal_entity_name = String(input.legalEntityName ?? '').trim().slice(0, 150) || null;
    }
    if (input.registeredAddress !== undefined) {
        next.registered_address = String(input.registeredAddress ?? '').trim().slice(0, 500) || null;
    }
    if (input.grievanceOfficerEmail !== undefined) {
        const raw = String(input.grievanceOfficerEmail ?? '').trim().toLowerCase();
        if (raw && !EMAIL_PATTERN.test(raw)) throw invalid('Grievance officer email is not a valid email address.', 'INVALID_GRIEVANCE_EMAIL');
        next.grievance_officer_email = raw || null;
    }

    if (input.claims !== undefined) {
        next.claims = normaliseClaims(input.claims);
    }

    await query(
        `INSERT INTO store_settings (setting_key, setting_value, description)
         VALUES ($1, $2::jsonb, 'Business details (FSSAI, GSTIN, legal entity, address, grievance officer)')
         ON CONFLICT (setting_key)
         DO UPDATE SET setting_value = EXCLUDED.setting_value, updated_at = NOW()`,
        [KEY, JSON.stringify(next)]
    );
    return toPublic(next);
}
