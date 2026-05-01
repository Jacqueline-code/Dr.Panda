/**
 * DR. PANDA HEALTH SYSTEM
 * ─────────────────────────────────────────────────────────────
 * ALL auth and data operations call the PHP API.
 * localStorage is only used for UI state (cart, selected slot).
 * API BASE: every fetch() goes to php/[endpoint].php
 *
 * SECTIONS
 *  1. API layer      — api(), requirePage()
 *  2. Seed doctors   — static display data merged with DB doctors
 *  3. Icons          — renderIcons()
 *  4. Helpers        — $, $$, showToast, validate, validateForm
 *  5. Cart           — localStorage cart helpers
 *  6. Notifications  — bell badge, panel, polling
 *  7. Shared init    — nav, bg-squares, accordion, signOut()
 *  8. Auth           — login, register
 *  9. Onboarding     — patient, doctor
 * 10. Patient dashboard
 * 11. Find Doctor
 * 12. Book Appointment
 * 13. Pharmacy
 * 14. Patient History
 * 15. Doctor Dashboard
 * 16. View Patient
 * 17. Emergency
 * 18. Router
 */

'use strict';

/* ══════════════════════════════════════════════════════════════
   1. API LAYER
   api(path, options) wraps fetch() with:
   - Automatic Content-Type: application/json
   - Credential cookies (session cookie sent on every request)
   - Unified error handling — throws on ok:false so callers
     can use try/catch without checking every response field
══════════════════════════════════════════════════════════════ */

const BASE = 'php/';

/**
 * api(endpoint, method, body)
 * Returns the parsed JSON response on success.
 * Throws an Error with the server's error message on failure.
 *
 * Examples:
 *   const { user } = await api('auth.php?action=me');
 *   const { appointments } = await api('appointments.php');
 *   await api('auth.php?action=logout', 'POST');
 *   const { user } = await api('auth.php?action=login','POST',{email,password});
 */
async function api(endpoint, method = 'GET', body = null) {
  const opts = {
    method,
    credentials: 'same-origin', // send session cookie
    headers: { 'Accept': 'application/json' },
  };
  if (body) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(BASE + endpoint, opts);
  } catch (e) {
    throw new Error('Network error — check that XAMPP Apache is running.');
  }
  const raw = await res.text();
  let data = null;
  try {
    data = raw ? JSON.parse(raw) : null;
  } catch (e) {
    const statusInfo = res.status ? ` (HTTP ${res.status})` : '';
    throw new Error(`Invalid response from server${statusInfo}. Make sure you opened the app from the correct server URL.`);
  }
  if (!data || typeof data !== 'object') {
    throw new Error('Server returned an empty response. Please try again.');
  }
  if (!res.ok || !data.ok) throw new Error(data.error || 'An error occurred.');
  return data;
}

/**
 * requirePage(role)
 * Call at the top of every protected page init function.
 * Checks /php/auth.php?action=me — if the session is missing
 * or the role is wrong the server returns 401/403 and we redirect.
 * Returns the user object on success.
 */
async function requirePage(role = null) {
  try {
    const { user } = await api('auth.php?action=me');
    if (role && user.role !== role) {
      const home = { patient: 'patient_dashboard.html', doctor: 'doctor_dashboard.html' };
      window.location.href = home[user.role] || 'login.html';
      return null;
    }
    return user;
  } catch (_) {
    window.location.href = 'login.html';
    return null;
  }
}

/* ══════════════════════════════════════════════════════════════
   2. STATIC SEED DOCTORS
   These 12 cards are always visible in Find Doctor for
   demonstration. The real registered doctors from the DB
   are appended by initFindDoctor() after fetching /php/doctors.php.
   generateSlots() converts start/end time into 30-min blocks.
══════════════════════════════════════════════════════════════ */
const SEED_DOCTORS = [
  {id:'s1', name:'Dr. Amara Nakato',      spec:'General Practitioner',         fee:35000, rating:4.8, bio:'10 years in primary care and preventive medicine.',                                slots:['08:00','09:00','09:30','10:00','11:00','14:00','15:30'], taken:[], payments:['Clinic','MTN','Airtel']},
  {id:'s2', name:'Dr. James Okello',      spec:'Cardiologist',                 fee:70000, rating:4.9, bio:'Interventional cardiology. Formerly at Mulago National Referral Hospital.',        slots:['08:00','09:00','10:30','13:00','15:00'],              taken:[], payments:['Clinic','NHIS','Bank']},
  {id:'s3', name:'Dr. Sarah Musoke',      spec:'Paediatrician',                fee:55000, rating:4.7, bio:'Child health, neonatology, and childhood immunisation programmes.',                slots:['08:30','09:00','10:00','11:30','14:30'],              taken:[], payments:['Clinic','MTN']},
  {id:'s4', name:'Dr. Peter Ssemakula',   spec:'Dermatologist',                fee:65000, rating:4.6, bio:'Skin, hair and nail disorders. Medical and cosmetic dermatology.',                slots:['09:00','10:00','11:00','14:00','16:00'],              taken:[], payments:['Clinic','Airtel','Bank']},
  {id:'s5', name:'Dr. Grace Aciro',       spec:'Obstetrician & Gynaecologist', fee:80000, rating:4.9, bio:'Maternal-foetal medicine, high-risk pregnancies, laparoscopic surgery.',          slots:['08:00','09:30','11:00','13:30','15:00'],              taken:[], payments:['Clinic','NHIS','MTN']},
  {id:'s6', name:'Dr. Moses Byamugisha',  spec:'General Practitioner',         fee:35000, rating:4.5, bio:'Diabetes and hypertension management. Community-oriented practice.',              slots:['09:00','10:30','12:00','14:00','16:30'],              taken:[], payments:['Clinic','MTN','Airtel']},
  {id:'s7', name:'Dr. Florence Atim',     spec:'Psychiatrist',                 fee:75000, rating:4.8, bio:'Mental health, anxiety, depression, psychosis. CBT trained.',                    slots:['09:00','10:00','11:30','14:00','15:30'],              taken:[], payments:['Clinic','NHIS','Bank']},
  {id:'s8', name:'Dr. Ronald Tumwine',    spec:'Orthopaedic Surgeon',          fee:90000, rating:4.7, bio:'Bone and joint surgery. Sports injuries and fracture management.',                slots:['08:00','09:30','11:00','14:30'],                      taken:[], payments:['Clinic','NHIS','Bank']},
  {id:'s9', name:'Dr. Harriet Nansubuga', spec:'Ophthalmologist',              fee:60000, rating:4.6, bio:'Cataract, glaucoma and diabetic retinopathy. Phacoemulsification surgery.',       slots:['09:00','10:00','13:00','14:00','15:00'],              taken:[], payments:['Clinic','MTN']},
  {id:'s10',name:'Dr. Isaac Mwesigye',    spec:'Endocrinologist',              fee:85000, rating:4.9, bio:'Diabetes, thyroid disorders and hormonal conditions.',                            slots:['08:30','10:00','11:30','14:00','16:00'],              taken:[], payments:['Clinic','NHIS','Airtel']},
  {id:'s11',name:'Dr. Lydia Nabwire',     spec:'Neurologist',                  fee:80000, rating:4.7, bio:"Stroke, epilepsy, headache disorders and Parkinson's disease.",                   slots:['09:00','10:30','13:00','15:00'],                      taken:[], payments:['Clinic','Bank']},
  {id:'s12',name:'Dr. Emmanuel Opolot',   spec:'General Surgeon',              fee:95000, rating:4.8, bio:'Laparoscopic and open surgery. Hernias, appendix and gallbladder.',              slots:['08:00','09:00','11:00','14:00','16:00'],              taken:[], payments:['Clinic','NHIS','Bank']},
];

const DRUGS = [
  {id:1, name:'Paracetamol 500mg',     cat:'Painkillers',    price:2500,  stock:85, allergens:[]},
  {id:2, name:'Ibuprofen 400mg',       cat:'Painkillers',    price:4500,  stock:60, allergens:['Ibuprofen','NSAIDs']},
  {id:3, name:'Diclofenac 50mg',       cat:'Painkillers',    price:5000,  stock:70, allergens:['NSAIDs']},
  {id:4, name:'Amoxicillin 500mg',     cat:'Antibiotics',    price:12000, stock:45, allergens:['Penicillin','Amoxicillin']},
  {id:5, name:'Metronidazole 400mg',   cat:'Antibiotics',    price:8000,  stock:72, allergens:[]},
  {id:6, name:'Azithromycin 250mg',    cat:'Antibiotics',    price:18000, stock:50, allergens:[]},
  {id:7, name:'Loratadine 10mg',       cat:'Antihistamines', price:3500,  stock:90, allergens:[]},
  {id:8, name:'Cetirizine 10mg',       cat:'Antihistamines', price:4000,  stock:82, allergens:[]},
  {id:9, name:'Omeprazole 20mg',       cat:'Antacids',       price:9000,  stock:55, allergens:[]},
  {id:10,name:'Ranitidine 150mg',      cat:'Antacids',       price:6500,  stock:65, allergens:[]},
  {id:11,name:'Metformin 500mg',       cat:'Diabetes',       price:7500,  stock:68, allergens:[]},
  {id:12,name:'Glibenclamide 5mg',     cat:'Diabetes',       price:6000,  stock:55, allergens:[]},
  {id:13,name:'Atenolol 50mg',         cat:'Blood Pressure', price:11000, stock:40, allergens:[]},
  {id:14,name:'Amlodipine 5mg',        cat:'Blood Pressure', price:13000, stock:58, allergens:[]},
  {id:15,name:'Salbutamol Inhaler',    cat:'Respiratory',    price:28000, stock:25, allergens:['Salbutamol']},
  {id:16,name:'Beclomethasone Inhaler',cat:'Respiratory',    price:35000, stock:30, allergens:[]},
  {id:17,name:'Vitamin C 1000mg',      cat:'Supplements',    price:6000,  stock:95, allergens:[]},
  {id:18,name:'Iron + Folic Acid',     cat:'Supplements',    price:5000,  stock:88, allergens:[]},
  {id:19,name:'Vitamin D3 1000IU',     cat:'Supplements',    price:8000,  stock:75, allergens:[]},
];

function generateSlots(start = '09:00', end = '17:00') {
  const slots = [];
  let [h, m] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  while (h < eh || (h === eh && m < em)) {
    slots.push(`${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`);
    m += 30; if (m >= 60) { m = 0; h++; }
  }
  return slots;
}

/** Convert a DB doctor row into the same shape as a SEED_DOCTORS entry */
function dbDoctorToCard(d) {
  return {
    id:       d.id,               // real numeric DB id
    name:     d.name.startsWith('Dr.') ? d.name : 'Dr. ' + d.name,
    spec:     d.specialisation || 'General Practitioner',
    fee:      d.fee_ugx || 35000,
    rating:   parseFloat(d.rating) || 4.5,
    bio:      d.bio || d.qualification || 'Registered practitioner on Dr. Panda.',
    slots:    generateSlots(d.start_time?.slice(0,5), d.end_time?.slice(0,5)),
    taken:    Array.isArray(d.taken) ? d.taken : [],
    payments: Array.isArray(d.payments) && d.payments.length ? d.payments : ['Clinic'],
  };
}

/* ══════════════════════════════════════════════════════════════
   3. ICONS
══════════════════════════════════════════════════════════════ */
const ICONS = {
  menu:            `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>`,
  search:          `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>`,
  cart:            `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 01-8 0"/></svg>`,
  bell:            `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 01-3.46 0"/></svg>`,
  x:               `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`,
  check:           `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20,6 9,17 4,12"/></svg>`,
  'chevron-down':  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="6,9 12,15 18,9"/></svg>`,
  'arrow-left':    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12,19 5,12 12,5"/></svg>`,
  'arrow-right':   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12,5 19,12 12,19"/></svg>`,
  plus:            `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`,
  trash:           `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="3,6 5,6 21,6"/><path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a1 1 0 011-1h4a1 1 0 011 1v2"/></svg>`,
  'check-circle':  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 11-5.93-9.14"/><polyline points="22,4 12,14.01 9,11.01"/></svg>`,
  'x-circle':      `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>`,
  info:            `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>`,
  alert:           `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
  stethoscope:     `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4.8 2.3A.3.3 0 105 2H4a2 2 0 00-2 2v5a6 6 0 006 6 6 6 0 006-6V4a2 2 0 00-2-2h-1"/><path d="M8 15v1a6 6 0 006 6 6 6 0 006-6v-4"/><circle cx="20" cy="10" r="2"/></svg>`,
  heart:           `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z"/></svg>`,
  'heart-pulse':   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0016.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 002 8.5c0 2.3 1.5 4.05 3 5.5l7 7 7-7z"/><polyline points="22,12 18,12 15,21 9,3 6,12 2,12"/></svg>`,
  pill:            `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M10.5 20.5L3.5 13.5a5 5 0 017.07-7.07l7 7a5 5 0 01-7.07 7.07z"/><line x1="8.5" y1="8.5" x2="15.5" y2="15.5"/></svg>`,
  calendar:        `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`,
  siren:           `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6.7 16.3A7 7 0 0117.4 6"/><path d="M2 20h2M22 20h-2"/><rect x="7" y="16" width="10" height="4" rx="1"/><line x1="12" y1="2" x2="12" y2="5"/><line x1="4.22" y1="5.22" x2="6.34" y2="7.34"/><line x1="19.78" y1="5.22" x2="17.66" y2="7.34"/></svg>`,
  droplets:        `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M7 16.3c2.2 0 4-1.83 4-4.05 0-1.16-.57-2.26-1.71-3.19S7.29 6.75 7 5.3c-.29 1.45-1.14 2.84-2.29 3.76S3 11.1 3 12.26c0 2.22 1.8 4.04 4 4.04z"/><path d="M12.56 6.6A10.97 10.97 0 0014 3.02c.5 2.5 2 4.9 4 6.5s3 3.5 3 5.5a6.98 6.98 0 01-11.91 4.97"/></svg>`,
  activity:        `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="22,12 18,12 15,21 9,3 6,12 2,12"/></svg>`,
  sun:             `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>`,
  apple:           `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20.94c1.5.06 4.03-.4 6-3.94a7 7 0 000-8c-1.5-2.5-3-4-5-4S10 7 9 7s-3.5 1.5-5 4a7 7 0 000 8c1.97 3.54 4.5 4 6 3.94z"/><path d="M12 7V3"/></svg>`,
  user:            `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`,
  mail:            `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>`,
  lock:            `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0110 0v4"/></svg>`,
  phone:           `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07A19.5 19.5 0 013.3 10.82 19.79 19.79 0 01.21 2.18 2 2 0 012.18 0h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L6.91 7.91a16 16 0 006.09 6.09l1.27-1.27a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z"/></svg>`,
  'map-pin':       `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/><circle cx="12" cy="10" r="3"/></svg>`,
  star:            `<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><polygon points="12,2 15.09,8.26 22,9.27 17,14.14 18.18,21.02 12,17.77 5.82,21.02 7,14.14 2,9.27 8.91,8.26 12,2"/></svg>`,
  'message-circle':`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/></svg>`,
  building:        `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 22V4a2 2 0 012-2h8a2 2 0 012 2v18z"/><path d="M6 12H4a2 2 0 00-2 2v6a2 2 0 002 2h2"/><path d="M18 9h2a2 2 0 012 2v9a2 2 0 01-2 2h-2"/></svg>`,
  shield:          `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`,
  smartphone:      `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="2" width="14" height="20" rx="2"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>`,
  banknote:        `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/></svg>`,
  eye:             `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`,
  home:            `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><polyline points="9,22 9,12 15,12 15,22"/></svg>`,
  'file-text':     `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14,2 14,8 20,8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>`,
  'log-out':       `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"/><polyline points="16,17 21,12 16,7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>`,
};

function renderIcons() {
  document.querySelectorAll('[data-icon]').forEach(el => {
    const svg = ICONS[el.dataset.icon];
    if (svg) {
      el.innerHTML = svg;
      el.style.cssText = 'display:inline-flex;align-items:center;justify-content:center;line-height:0;vertical-align:middle';
    }
  });
}

/* ══════════════════════════════════════════════════════════════
   4. HELPERS
══════════════════════════════════════════════════════════════ */
const $  = (s, ctx = document) => ctx.querySelector(s);
const $$ = (s, ctx = document) => [...ctx.querySelectorAll(s)];

function showToast(msg, type = 'info') {
  let c = document.getElementById('toast-container');
  if (!c) { c = document.createElement('div'); c.id = 'toast-container'; document.body.appendChild(c); }
  const icons = { success:'check-circle', error:'x-circle', warn:'alert', info:'info' };
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.innerHTML = `<span data-icon="${icons[type]||'info'}"></span><span>${msg}</span>`;
  c.appendChild(t);
  renderIcons();
  setTimeout(() => t.remove(), 3900);
}

/** Validate a single input. Finds .form-error via .closest('.form-group'). */
function validate(input) {
  const v = input.value.trim(), r = input.dataset;
  let err = '';
  if (r.required !== undefined && !v)               err = 'This field is required.';
  else if (r.email !== undefined && v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) err = 'Enter a valid email address.';
  else if (r.minlen && v.length < +r.minlen)        err = `Minimum ${r.minlen} characters required.`;
  else if (r.phone !== undefined && v && !/^[0-9+\s\-]{7,15}$/.test(v)) err = 'Enter a valid phone number.';
  input.classList.toggle('error', !!err);
  input.classList.toggle('valid', !err && !!v);
  const errEl = input.closest('.form-group')?.querySelector('.form-error');
  if (errEl) errEl.textContent = err;
  return !err;
}

function validateForm(form) {
  return $$('[data-required],[data-email],[data-phone]', form).map(validate).every(Boolean);
}

/** Set button to loading state while async work runs */
function btnLoading(btn, loading) {
  if (loading) {
    btn.dataset.orig = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span style="opacity:.6">Working…</span>';
  } else {
    btn.disabled = false;
    btn.innerHTML = btn.dataset.orig || btn.innerHTML;
    renderIcons();
  }
}

function setEl(id, v) { const el = document.getElementById(id); if (el) el.textContent = v; }

/* ══════════════════════════════════════════════════════════════
   5. CART  (localStorage — not auth-sensitive)
══════════════════════════════════════════════════════════════ */
const Cart = {
  get()       { try { return JSON.parse(localStorage.getItem('dp_cart')||'[]'); } catch(e){ return []; } },
  set(c)      { localStorage.setItem('dp_cart', JSON.stringify(c)); },
  clear()     { localStorage.removeItem('dp_cart'); },
  count()     { return this.get().reduce((s,i)=>s+i.qty,0); },
  add(id, name, price) {
    const c = this.get(), ex = c.find(i=>i.id==id); 
    if (ex) ex.qty++; else c.push({id,name,price,qty:1});
    this.set(c);
  },
  change(id, delta) {
    let c = this.get(); const item = c.find(i=>i.id==id); 
    if (!item) return; item.qty += delta;
    if (item.qty <= 0) c = c.filter(i=>i.id!=id); 
    this.set(c);
  },
};

function updateCartBadge() {
  const n = Cart.count();
  $$('.cart-count').forEach(el=>{ el.textContent=n; el.style.display=n?'flex':'none'; });
}

/* ══════════════════════════════════════════════════════════════
   6. NOTIFICATIONS
   The bell badge polls /php/notifications.php?unread=1 every
   30 seconds. The panel fetches all notifications on open.
══════════════════════════════════════════════════════════════ */
async function refreshNotifBadge() {
  try {
    const { unread } = await api('notifications.php?unread=1');
    $$('.notif-count').forEach(el=>{ el.textContent=unread; el.style.display=unread?'flex':'none'; });
  } catch(_) { /* not logged in — ignore */ }
}

function initNotifPanel() {
  const btn = document.getElementById('notif-btn');
  const panel = document.getElementById('notif-panel');
  if (!btn || !panel) return;

  btn.addEventListener('click', async () => {
    const open = panel.style.display === 'block';
    panel.style.display = open ? 'none' : 'block';
    if (!open) {
      panel.innerHTML = '<div class="notif-header">Notifications</div><div style="padding:16px;text-align:center;color:var(--text-muted)">Loading…</div>';
      try {
        const { notifications } = await api('notifications.php');
        await api('notifications.php?action=read', 'POST');
        renderNotifPanel(panel, notifications);
        $$('.notif-count').forEach(el=>{ el.textContent='0'; el.style.display='none'; });
      } catch(e) { panel.innerHTML = '<div class="notif-header">Notifications</div><div style="padding:16px;color:var(--danger);font-size:.875rem">Could not load notifications.</div>'; }
    }
  });

  document.addEventListener('click', e => {
    if (!btn.contains(e.target) && !panel.contains(e.target)) panel.style.display = 'none';
  });
}

function renderNotifPanel(panel, notifs) {
  const ic = { appointment:'calendar', prescription:'pill', response:'check-circle', info:'info' };
  if (!notifs.length) {
    panel.innerHTML = '<div class="notif-header">Notifications</div><div style="padding:20px;text-align:center;color:var(--text-muted);font-size:.875rem">No notifications yet.</div>';
    return;
  }
  panel.innerHTML = '<div class="notif-header">Notifications</div>' +
    notifs.map(n => `
      <div style="display:flex;gap:12px;padding:14px 16px;border-bottom:1px solid var(--border-soft);${!n.is_read?'background:rgba(167,118,147,.05)':''}">
        <div class="stat-icon mauve" style="width:36px;height:36px;flex-shrink:0"><span data-icon="${ic[n.type]||'info'}"></span></div>
        <div style="flex:1">
          <div style="font-weight:600;font-size:.875rem;color:var(--navy)">${n.title}</div>
          <div style="font-size:.8rem;color:var(--text-muted);margin-top:2px">${n.body}</div>
          <div style="font-size:.72rem;color:var(--text-faint);margin-top:4px">${new Date(n.created_at).toLocaleString('en-GB',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'})}</div>
        </div>
      </div>`).join('');
  renderIcons();
}

/* ══════════════════════════════════════════════════════════════
   7. SHARED INIT
══════════════════════════════════════════════════════════════ */
function initShared() {
  renderIcons();
  initBgSquares();
  initNav();
  initAccordion();
}

function initBgSquares() {
  const sq = document.querySelector('.bg-squares');
  if (!sq) return;
  const sizes     = [60,80,100,120,90,70,110,50,85,95,65,75];
  const positions = [[5,8],[15,60],[25,30],[40,75],[55,10],[65,50],[75,20],[85,70],[10,40],[50,55],[30,85],[70,35]];
  sizes.forEach((s,i) => {
    const span = document.createElement('span');
    span.style.cssText=`width:${s}px;height:${s}px;top:${positions[i][0]}%;left:${positions[i][1]}%;--dur:${10+i*1.2}s;--delay:${i*0.4}s`;
    sq.appendChild(span);
  });
}

function initNav() {
  const nav = document.querySelector('.nav');
  if (!nav) return;
  window.addEventListener('scroll', () => nav.classList.toggle('scrolled', scrollY > 20), { passive: true });
  const burger = nav.querySelector('.hamburger'), drawer = document.querySelector('.nav-drawer');
  if (burger && drawer) burger.addEventListener('click', () => { burger.classList.toggle('open'); drawer.classList.toggle('open'); });
  updateCartBadge();
  refreshNotifBadge();
  initNotifPanel();
  // Poll unread count every 30 s
  setInterval(refreshNotifBadge, 30000);
}

function initAccordion() {
  // Single delegated listener — works for dynamically injected cards too
  document.addEventListener('click', e => {
    const header = e.target.closest('.acc-header'); if (!header) return;
    const item = header.closest('.acc-item'), body = item.querySelector('.acc-body');
    const open = item.classList.contains('open');
    item.closest('.accordion')?.querySelectorAll('.acc-item.open').forEach(o => {
      o.classList.remove('open'); o.querySelector('.acc-body').style.maxHeight = '0';
    });
    if (!open) { item.classList.add('open'); body.style.maxHeight = body.scrollHeight + 'px'; }
  });
}

async function signOut() {
  try { await api('auth.php?action=logout', 'POST'); } catch(_){}
  Cart.clear();
  window.location.href = 'login.html';
}

/* ══════════════════════════════════════════════════════════════
   8. AUTH
══════════════════════════════════════════════════════════════ */
function initLogin() {
  const form = document.getElementById('login-form');
  if (!form) return;

  if (new URLSearchParams(location.search).get('reason') === 'timeout')
    showToast('Signed out after a period of inactivity.', 'warn');

  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (!validateForm(form)) return;
    const submitBtn = form.querySelector('[type=submit]');
    btnLoading(submitBtn, true);
    try {
      const { user } = await api('auth.php?action=login', 'POST', {
        email:    $('#login-email').value.trim(),
        password: $('#login-pass').value,
      });
      // Redirect based on role and onboarding status
      if (user.role === 'patient' && !user.onboarded) window.location.href = 'onboarding.html';
      else if (user.role === 'doctor' && !user.onboarded) window.location.href = 'doctor_onboarding.html';
      else if (user.role === 'doctor') window.location.href = 'doctor_dashboard.html';
      else window.location.href = 'patient_dashboard.html';
    } catch(err) {
      showToast(err.message, 'error');
      btnLoading(submitBtn, false);
    }
  });

  document.getElementById('toggle-pass')?.addEventListener('click', function() {
    const p = document.getElementById('login-pass');
    p.type = p.type === 'password' ? 'text' : 'password';
    this.textContent = p.type === 'password' ? 'Show' : 'Hide';
  });
  $$('input', form).forEach(i => i.addEventListener('blur', () => validate(i)));
}

function initRegister() {
  const form = document.getElementById('register-form');
  if (!form) return;
  let role = '';

  $$('.role-card').forEach(card => {
    card.addEventListener('click', () => {
      $$('.role-card').forEach(c => c.classList.remove('selected'));
      card.classList.add('selected'); role = card.dataset.role;
      const df = document.getElementById('doctor-fields');
      if (df) df.style.display = role === 'doctor' ? 'block' : 'none';
    });
  });

  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (!role) { showToast('Please select a role.', 'warn'); return; }
    if (!validateForm(form)) return;
    const submitBtn = form.querySelector('[type=submit]');
    btnLoading(submitBtn, true);
    try {
      const { user } = await api('auth.php?action=register', 'POST', {
        name:           $('#reg-name').value.trim(),
        email:          $('#reg-email').value.trim(),
        password:       $('#reg-pass').value,
        phone:          ($('#reg-phone')?.value || '').trim(),
        role,
        specialisation: ($('#reg-spec')?.value || '').trim(),
      });
      if (role === 'patient') window.location.href = 'onboarding.html';
      else window.location.href = 'doctor_onboarding.html';
    } catch(err) {
      showToast(err.message, 'error');
      btnLoading(submitBtn, false);
    }
  });
  $$('input', form).forEach(i => i.addEventListener('blur', () => validate(i)));
}

/* ══════════════════════════════════════════════════════════════
   9. ONBOARDING
══════════════════════════════════════════════════════════════ */
function wizardInit(total) {
  let step = 1;
  function go(n) {
    $$('.wizard-step').forEach(s => s.style.display = (+s.dataset.step === n) ? 'block' : 'none');
    $$('.step-item').forEach((s,i) => { s.classList.toggle('active',i+1===n); s.classList.toggle('done',i+1<n); });
    $$('.step-line').forEach((l,i) => l.classList.toggle('done', i+1<n));
    step = n;
  }
  $$('.btn-next-step').forEach(b => b.addEventListener('click', () => { if(step<total) go(step+1); }));
  $$('.btn-prev-step').forEach(b => b.addEventListener('click', () => { if(step>1) go(step-1); }));
  go(1);
}

async function initOnboarding() {
  const user = await requirePage('patient'); if (!user) return;
  wizardInit(3);
  $$('.allergen-tag').forEach(t => t.addEventListener('click', () => t.classList.toggle('selected')));

  document.getElementById('finish-onboarding')?.addEventListener('click', async function() {
    btnLoading(this, true);
    try {
      await api('onboard.php?role=patient', 'POST', {
        dob:         $('#dob')?.value || '',
        gender:      $('#gender')?.value || '',
        blood_group: $('#blood-group')?.value || '',
        district:    $('#district')?.value || '',
        allergens:   $$('.allergen-tag.selected').map(t => t.textContent.trim()),
      });
      showToast('Profile saved.', 'success');
      setTimeout(() => window.location.href = 'patient_dashboard.html', 800);
    } catch(err) { showToast(err.message, 'error'); btnLoading(this, false); }
  });
}

async function initDoctorOnboarding() {
  const user = await requirePage('doctor'); if (!user) return;
  wizardInit(3);
  $$('.day-tag,.pay-tag,.lang-tag').forEach(t => t.addEventListener('click', () => t.classList.toggle('selected')));

  document.getElementById('finish-doctor-onboarding')?.addEventListener('click', async function() {
    const spec = $('#doc-spec')?.value;
    if (!spec) { showToast('Please select your specialisation.', 'warn'); return; }
    btnLoading(this, true);
    try {
      await api('onboard.php?role=doctor', 'POST', {
        specialisation: spec,
        qualification:  $('#doc-qual')?.value.trim() || '',
        experience:     $('#doc-exp')?.value || '',
        bio:            $('#doc-bio')?.value.trim() || '',
        fee:            parseInt($('#doc-fee')?.value) || 35000,
        start_time:     $('#doc-start')?.value || '09:00',
        end_time:       $('#doc-end')?.value   || '17:00',
        working_days:   $$('.day-tag.selected').map(t=>t.dataset.day),
        payments:       $$('.pay-tag.selected').map(t=>t.dataset.pay),
        clinic:         $('#doc-clinic')?.value.trim()   || '',
        district:       $('#doc-district')?.value        || '',
        address:        $('#doc-address')?.value.trim()  || '',
        languages:      $$('.lang-tag.selected').map(t=>t.dataset.lang),
      });
      showToast('Profile saved.', 'success');
      setTimeout(() => window.location.href = 'doctor_dashboard.html', 800);
    } catch(err) { showToast(err.message, 'error'); btnLoading(this, false); }
  });
}

/* ══════════════════════════════════════════════════════════════
   10. PATIENT DASHBOARD
══════════════════════════════════════════════════════════════ */
const TIPS = [
  {icon:'heart',       text:'Drink at least 8 glasses of water daily to stay properly hydrated.'},
  {icon:'activity',    text:'30 minutes of moderate exercise most days helps lower blood pressure.'},
  {icon:'sun',         text:'Aim for 7 to 9 hours of sleep each night for optimal recovery.'},
  {icon:'apple',       text:'Fill half your plate with vegetables and fruits at every meal.'},
  {icon:'droplets',    text:'Wash hands for at least 20 seconds to prevent spreading infections.'},
  {icon:'heart-pulse', text:'Regular check-ups catch issues early. Book your next appointment today.'},
];

async function initPatientDashboard() {
  const user = await requirePage('patient'); if (!user) return;
  setEl('patient-name', user.name);

  // Fetch appointments from DB
  const listEl = document.getElementById('recent-appts');
  try {
    const { appointments } = await api('appointments.php');
    setEl('appt-count', appointments.length);
    if (listEl) {
      if (!appointments.length) {
        listEl.innerHTML = '<p class="text-muted" style="font-size:.875rem">No appointments yet. <a href="find_doctor.html">Find a doctor</a> to get started.</p>';
      } else {
        listEl.innerHTML = appointments.slice(0,4).map(a => {
          const sc = {confirmed:'success',declined:'danger',pending:'warn',completed:'navy'}[a.status]||'warn';
          const resp = a.doctor_response
            ? `<div style="margin-top:8px;padding:10px 14px;background:rgba(58,125,94,.07);border-left:3px solid var(--success);border-radius:var(--r);font-size:.83rem"><strong style="color:var(--success)">Doctor's response:</strong> ${a.doctor_response}</div>` : '';
          return `<div class="glass-card" style="margin-bottom:10px;padding:18px;display:flex;flex-direction:column;gap:6px">
            <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px">
              <div><div style="font-weight:700;color:var(--navy)">${a.doctor_name} — ${a.spec}</div><small>${a.date} · ${a.slot}</small></div>
              <span class="pill pill-${sc}" style="flex-shrink:0">${a.status.charAt(0).toUpperCase()+a.status.slice(1)}</span>
            </div>
            ${a.notes?`<small style="color:var(--text-muted)">${a.notes}</small>`:''}${resp}
          </div>`;
        }).join('');
        renderIcons();
      }
    }
  } catch(e) { if(listEl) listEl.innerHTML='<p class="text-muted" style="font-size:.875rem">Could not load appointments.</p>'; }

  // Medication count from prescriptions
  try {
    const { prescriptions } = await api('prescriptions.php');
    setEl('med-count', prescriptions.reduce((s,rx)=>s+rx.drugs.length,0));
  } catch(_) {}

  // Health tip rotator
  let tipIdx = 0;
  function showTip() {
    const textEl=document.getElementById('health-tip-text'), iconEl=document.getElementById('health-tip-icon');
    if(!textEl) return;
    const tip=TIPS[tipIdx%TIPS.length];
    if(iconEl){iconEl.dataset.icon=tip.icon;renderIcons();}
    textEl.textContent=tip.text; tipIdx++;
  }
  showTip(); setInterval(showTip, 6000);

  // Pharmacy highlights so drugs are visible on dashboard immediately.
  const drugWrap = document.getElementById('dashboard-drugs');
  if (drugWrap) {
    const top = [...DRUGS].sort((a,b)=>b.stock-a.stock).slice(0,6);
    drugWrap.innerHTML = top.map(d => `
      <div class="glass-card" style="padding:16px;display:flex;flex-direction:column;gap:8px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px">
          <div style="font-weight:700;color:var(--navy);font-size:.9rem">${d.name}</div>
          <span class="pill pill-mauve" style="font-size:.68rem">${d.cat}</span>
        </div>
        <small style="color:var(--text-muted)">UGX ${d.price.toLocaleString()} · Stock ${d.stock}%</small>
        <a href="pharmacy.html" class="btn btn-glass btn-sm" style="justify-content:center;text-decoration:none">
          Open Pharmacy
        </a>
      </div>
    `).join('');
  }
}

/* ══════════════════════════════════════════════════════════════
   11. FIND DOCTOR
   Loads registered DB doctors, merges with SEED_DOCTORS,
   deduplicates by matching name (seed id 's2' === DB id 2 for
   Dr. James Okello). DB doctor overrides seed if same name.
══════════════════════════════════════════════════════════════ */
async function initFindDoctor() {
  const user = await requirePage('patient'); if (!user) return;
  const grid = document.getElementById('doctors-grid');
  if (!grid) return;

  // Show seeds immediately while DB loads
  let doctors = [...SEED_DOCTORS];
  let filter='all', query='';

  function filtered() {
    return doctors.filter(d=>{
      const mf = filter==='all' || d.spec.toLowerCase().includes(filter.toLowerCase());
      const ms = !query || d.name.toLowerCase().includes(query) || d.spec.toLowerCase().includes(query);
      return mf && ms;
    });
  }

  function renderDoctors() {
    const list=filtered();
    if(!list.length){grid.innerHTML='<p class="text-muted text-center" style="grid-column:1/-1;padding:40px">No doctors match your search.</p>';return;}
    grid.innerHTML=list.map(d=>{
      const ini=d.name.split(' ').slice(1,3).map(w=>w[0]).join('');
      const slotHtml=d.slots.map(s=>
        `<div class="slot${d.taken.includes(s)?' taken':''}" data-slot="${s}" data-docid="${d.id}" onclick="selectSlot(this)">${s}</div>`
      ).join('');
      return `<div class="doctor-card">
        <div class="doctor-card-top">
          <div class="doc-avatar-initials">${ini}</div>
          <div style="flex:1">
            <div class="card-title">${d.name}</div>
            <div class="card-subtitle" style="font-size:.8rem;color:var(--mauve);font-weight:500">${d.spec}</div>
            <div style="display:flex;align-items:center;gap:6px;margin-top:6px;flex-wrap:wrap">
              <span data-icon="star" style="width:14px;height:14px;color:#e8a838"></span>
              <small>${d.rating}</small>
              <span class="pill pill-mauve" style="font-size:.7rem">UGX ${Number(d.fee).toLocaleString()}</span>
            </div>
          </div>
        </div>
        <div class="accordion" style="margin:0 16px 12px">
          <div class="acc-item">
            <div class="acc-header"><span>View profile &amp; book</span><span data-icon="chevron-down"></span></div>
            <div class="acc-body"><div class="acc-body-inner">
              <p style="margin-bottom:8px">${d.bio}</p>
              <p style="margin-bottom:12px"><small>Accepts: ${d.payments.join(' · ')}</small></p>
              <p style="font-size:.76rem;font-weight:700;color:var(--navy);text-transform:uppercase;letter-spacing:.05em;margin-bottom:8px">Available Slots</p>
              <div class="slot-grid" id="slots-${d.id}">${slotHtml}</div>
              <button class="btn btn-primary w-full" style="margin-top:12px;justify-content:center" onclick="goBook('${d.id}')">
                <span data-icon="calendar"></span> Book Appointment
              </button>
            </div></div>
          </div>
        </div>
      </div>`;
    }).join('');
    renderIcons();
  }

  renderDoctors(); // render seeds immediately

  // Fetch real DB doctors and merge
  try {
    const { doctors: dbDocs } = await api('doctors.php');
    const seedNames = new Set(SEED_DOCTORS.map(d=>d.name));
    const extras = dbDocs
      .filter(d => !seedNames.has(d.name.startsWith('Dr.')?d.name:'Dr. '+d.name))
      .map(dbDoctorToCard);
    doctors = [...SEED_DOCTORS, ...extras];
    renderDoctors();
  } catch(_) { /* DB not connected seeds still show */ }

  document.getElementById('doctor-search')?.addEventListener('input', e => {
    query = e.target.value.trim().toLowerCase(); renderDoctors();
  });
  document.querySelector('.filter-row')?.addEventListener('click', e => {
    const pill=e.target.closest('.filter-pill'); if(!pill) return;
    $$('.filter-pill').forEach(p=>p.classList.remove('active')); pill.classList.add('active');
    filter=pill.dataset.cat||'all'; renderDoctors();
  });
}

// Global — called from onclick in injected HTML
function selectSlot(el) {
  if(el.classList.contains('taken')) return;
  const docId=el.dataset.docid;
  document.querySelectorAll(`#slots-${docId} .slot`).forEach(s=>s.classList.remove('selected'));
  el.classList.add('selected');
  sessionStorage.setItem('sel_doc', docId);
  sessionStorage.setItem('sel_slot', el.dataset.slot);
}

function goBook(docId) {
  const slot = sessionStorage.getItem('sel_slot');
  const sid  = sessionStorage.getItem('sel_doc');
  if (!slot || String(sid) !== String(docId)) { showToast('Please select an available time slot first.','warn'); return; }
  window.location.href=`book_appointment.html?doc=${encodeURIComponent(docId)}&slot=${encodeURIComponent(slot)}`;
}

/* ══════════════════════════════════════════════════════════════
   12. BOOK APPOINTMENT
══════════════════════════════════════════════════════════════ */
async function initBooking() {
  const user = await requirePage('patient'); if (!user) return;
  const params = new URLSearchParams(location.search);
  const docId  = params.get('doc');
  const slot   = params.get('slot');

  // Find doctor from seeds or fetch from DB
  let doc = SEED_DOCTORS.find(d=>String(d.id)===String(docId));
  if (!doc) {
    try {
      const { doctor } = await api(`doctors.php?id=${docId}`);
      doc = dbDoctorToCard(doctor);
    } catch(e) { showToast('Doctor not found.','error'); return; }
  }

  setEl('book-doc-name', doc.name); setEl('book-doc-spec', doc.spec);
  setEl('book-slot', slot);
  setEl('book-fee',   'UGX ' + Number(doc.fee).toLocaleString());
  setEl('book-fee-2', 'UGX ' + Number(doc.fee).toLocaleString());
  setEl('book-total', 'UGX ' + (Number(doc.fee)+2000).toLocaleString());
  setEl('book-doc-initials', doc.name.split(' ').slice(1,3).map(w=>w[0]).join(''));

  // Payment selection — delegated
  document.addEventListener('click', e => {
    const opt=e.target.closest('.pay-option'); if(!opt) return;
    $$('.pay-option').forEach(o=>{o.classList.remove('selected');o.querySelector('.pay-sub')?.classList.remove('open');});
    opt.classList.add('selected'); opt.querySelector('.pay-sub')?.classList.add('open');
  });

  const confirmBtn = document.getElementById('confirm-booking');
  confirmBtn?.addEventListener('click', async () => {
    const notes  = document.getElementById('booking-notes')?.value.trim()||'';
    const payEl  = document.querySelector('.pay-option.selected');
    const pay    = payEl?.dataset.method || 'clinic';
    const today  = new Date().toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'});
    btnLoading(confirmBtn, true);
    try {
      await api('appointments.php', 'POST', {
        doctor_id: docId,
        slot, date: today,
        fee: doc.fee,
        notes, payment_method: pay,
      });
      sessionStorage.removeItem('sel_doc'); sessionStorage.removeItem('sel_slot');
      showToast('Appointment request sent. Awaiting doctor confirmation.','success');
      setTimeout(()=>window.location.href='patient_dashboard.html', 1400);
    } catch(err) { showToast(err.message,'error'); btnLoading(confirmBtn, false); }
  });
}

/* ══════════════════════════════════════════════════════════════
   13. PHARMACY
══════════════════════════════════════════════════════════════ */
async function initPharmacy() {
  const user = await requirePage('patient'); if (!user) return;

  // Fetch patient allergens from session (returned by /me)
  const { user: me } = await api('auth.php?action=me');
  const ua = Array.isArray(me.allergens) ? me.allergens : [];

  // Prescribed drugs section
  const rxSec = document.getElementById('rx-section');
  try {
    const { prescriptions } = await api('prescriptions.php');
    if (rxSec && prescriptions.length) {
      rxSec.innerHTML=
        `<div style="display:flex;align-items:center;gap:10px;margin-bottom:14px">
           <h3 class="section-title" style="margin-bottom:0">My <span>Prescriptions</span></h3>
           <span class="pill pill-mauve">${prescriptions.length} active</span>
         </div>`+
        prescriptions.map(rx=>`
          <div class="glass-card glass-mauve" style="margin-bottom:12px">
            <div style="font-weight:700;color:var(--navy)">${rx.doctor_name}</div>
            <small>${rx.created_at?.split(' ')[0]||''}</small>
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
              ${rx.drugs.map(d=>`
                <div style="display:flex;align-items:center;gap:10px;background:rgba(255,255,255,.65);padding:10px 14px;border-radius:var(--r-lg);border:1px solid var(--border-soft)">
                  <div><div style="font-weight:700;font-size:.875rem;color:var(--navy)">${d.drug_name}</div><small>${d.dose} · ${d.duration}</small></div>
                  <button class="btn btn-primary btn-sm" onclick="addPrescribedToCart('${d.drug_name.replace(/'/g,"\\'")}',${getPrescribedPrice(d.drug_name)})">Add <span data-icon="plus"></span></button>
                </div>`).join('')}
          </div>`).join('');
      renderIcons();
    } else if (rxSec) { rxSec.innerHTML=''; }
  } catch(_) { if(rxSec) rxSec.innerHTML=''; }

  // Build shelves
  const container=document.getElementById('shelves-container'); if(!container) return;
  const shelves={};
  DRUGS.forEach(d=>{if(!shelves[d.cat])shelves[d.cat]=[];shelves[d.cat].push(d);});
  Object.entries(shelves).forEach(([cat,drugs])=>{
    const flag=drugs.some(d=>d.allergens.some(a=>ua.includes(a)));
    container.insertAdjacentHTML('beforeend',`
      <div class="shelf">
        <div class="shelf-label">${cat}${flag?'<span class="pill pill-danger" style="font-size:.63rem;margin-left:8px;vertical-align:middle">Allergen</span>':''}</div>
        <div class="shelf-rail">
          <div class="shelf-tray">
            ${drugs.map(d=>{
              const conflict=d.allergens.some(a=>ua.includes(a));
              const sc=d.stock>70?'high':d.stock>40?'medium':'low';
              return `<div class="drug-card${conflict?' allergen-flag':''}">
                <div class="drug-icon"><span data-icon="pill"></span></div>
                <div class="drug-name">${d.name}</div>
                <div class="drug-cat">${d.cat}</div>
                <div class="drug-price">UGX ${d.price.toLocaleString()}</div>
                <div class="drug-stock"><small style="font-size:.7rem;color:var(--text-muted)">Stock ${d.stock}%</small>
                  <div class="stock-bar"><div class="stock-fill ${sc}" style="width:${d.stock}%"></div></div>
                </div>
                <button class="drug-add-btn" onclick="addToCart(${d.id})">Add to cart</button>
              </div>`;
            }).join('')}
          </div>
        </div>
      </div>`);
  });
  renderIcons(); renderCart(); initCheckout();
}

function getPrescribedPrice(name){return DRUGS.find(d=>d.name===name)?.price||5000;}

function addPrescribedToCart(name,price){ Cart.add('rx-'+name,name,price); renderCart(); updateCartBadge(); showToast(`${name} added.`,'success'); }

function addToCart(id){
  const d=DRUGS.find(x=>x.id===id); if(!d) return;
  // Allergen warning — fetch from live session
  api('auth.php?action=me').then(({user})=>{
    const ua=Array.isArray(user.allergens)?user.allergens:[];
    if(d.allergens.some(a=>ua.includes(a))) showToast(`Allergen warning: ${d.name} may conflict with your recorded allergies.`,'warn');
  }).catch(()=>{});
  Cart.add(id,d.name,d.price); renderCart(); updateCartBadge(); showToast(`${d.name} added.`,'success');
}

function renderCart(){
  const cart=Cart.get(),listEl=document.getElementById('cart-items'),emptyEl=document.getElementById('cart-empty'),subEl=document.getElementById('cart-subtotal'),totEl=document.getElementById('cart-total');
  if(!listEl) return;
  const sub=cart.reduce((s,i)=>s+i.price*i.qty,0);
  if(!cart.length){if(emptyEl)emptyEl.style.display='block';listEl.innerHTML='';}
  else{
    if(emptyEl)emptyEl.style.display='none';
    listEl.innerHTML=cart.map(item=>`
      <div class="cart-item">
        <div class="cart-item-name">${item.name}<br><small>${item.qty} × UGX ${item.price.toLocaleString()}</small></div>
        <div class="qty-ctrl">
          <button class="qty-btn" onclick="Cart.change('${item.id}',-1);renderCart();updateCartBadge()">−</button>
          <span style="font-weight:700;min-width:18px;text-align:center">${item.qty}</span>
          <button class="qty-btn" onclick="Cart.change('${item.id}',1);renderCart();updateCartBadge()">+</button>
        </div>
      </div>`).join('');
  }
  if(subEl)subEl.textContent='UGX '+sub.toLocaleString();
  if(totEl)totEl.textContent='UGX '+(sub+5000).toLocaleString();
}

function initCheckout(){
  let cs=1;
  document.getElementById('proceed-checkout')?.addEventListener('click',()=>{
    if(!Cart.count()){showToast('Your cart is empty.','warn');return;}
    document.getElementById('checkout-modal')?.classList.add('open'); goCS(1);
  });
  document.getElementById('close-checkout')?.addEventListener('click',()=>document.getElementById('checkout-modal')?.classList.remove('open'));
  function goCS(n){
    cs=n;
    $$('.cs-step').forEach((s,i)=>{s.classList.toggle('active',i+1===n);s.classList.toggle('done',i+1<n);});
    $$('.checkout-panel').forEach((p,i)=>p.classList.toggle('active',i+1===n));
  }
  document.getElementById('checkout-modal')?.addEventListener('click',e=>{
    const opt=e.target.closest('.pay-option'); if(!opt) return;
    $$('.pay-option',document.getElementById('checkout-modal')).forEach(o=>{o.classList.remove('selected');o.querySelector('.pay-sub')?.classList.remove('open');});
    opt.classList.add('selected'); opt.querySelector('.pay-sub')?.classList.add('open');
  });
  document.getElementById('checkout-next-1')?.addEventListener('click',()=>goCS(2));
  document.getElementById('checkout-next-2')?.addEventListener('click',()=>{
    const sel=document.querySelector('#checkout-modal .pay-option.selected');
    if(!sel){showToast('Select a payment method.','warn');return;}
    setEl('order-summary-total','UGX '+(Cart.get().reduce((s,i)=>s+i.price*i.qty,0)+5000).toLocaleString());
    setEl('order-payment-method',sel.querySelector('strong')?.textContent||'');
    goCS(3);
  });
  document.getElementById('checkout-confirm')?.addEventListener('click',()=>{
    Cart.clear(); document.getElementById('checkout-modal')?.classList.remove('open');
    renderCart(); updateCartBadge();
    showToast('Order placed. Your medication will be delivered shortly.','success');
  });
}

/* ══════════════════════════════════════════════════════════════
   14. PATIENT HISTORY
══════════════════════════════════════════════════════════════ */
async function initPatientHistory() {
  const user = await requirePage('patient'); if (!user) return;
  const dynWrap = document.getElementById('dynamic-history');
  if (dynWrap) {
    try {
      const [{ appointments }, { prescriptions }] = await Promise.all([api('appointments.php'), api('prescriptions.php')]);
      const confirmed = appointments.filter(a=>a.status==='confirmed');
      if (confirmed.length || prescriptions.length) {
        dynWrap.innerHTML='<h3 class="section-title" style="margin-bottom:16px">Your <span>Records</span></h3><div class="timeline">'+
          confirmed.map(a=>`
            <div class="tl-item">
              <div class="tl-spine"><div class="tl-dot new"></div><div class="tl-line"></div></div>
              <div class="tl-content glass-card">
                <div class="tl-date">${a.date}</div>
                <div class="card-title">${a.spec} — ${a.doctor_name}</div>
                <p style="margin-top:4px">${a.notes||'No notes.'}</p>
                ${a.doctor_response?`<div style="margin-top:6px;font-size:.83rem;color:var(--success)"><strong>Doctor:</strong> ${a.doctor_response}</div>`:''}
              </div>
            </div>`).join('')+
          prescriptions.map(rx=>`
            <div class="tl-item">
              <div class="tl-spine"><div class="tl-dot new"></div><div class="tl-line"></div></div>
              <div class="tl-content glass-card">
                <div class="tl-date">${rx.created_at?.split(' ')[0]||''}</div>
                <div class="card-title">Prescription — ${rx.doctor_name}</div>
                <div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap">
                  ${rx.drugs.map(d=>`<span class="pill pill-navy">${d.drug_name}</span>`).join('')}
                </div>
              </div>
            </div>`).join('')+
          '</div>';
      }
    } catch(_) {}
  }
  const search=document.getElementById('history-search');
  if(search) search.addEventListener('input',()=>{
    const q=search.value.toLowerCase();
    $$('.tl-item').forEach(item=>item.style.display=item.textContent.toLowerCase().includes(q)?'':'none');
  });
}

/* ══════════════════════════════════════════════════════════════
   15. DOCTOR DASHBOARD
══════════════════════════════════════════════════════════════ */
async function initDoctorDashboard() {
  const user = await requirePage('doctor'); if (!user) return;
  setEl('doctor-name',    (user.name||'Doctor').replace(/^Dr\.?\s*/i,''));
  setEl('doctor-subtitle',[user.specialisation,user.clinic].filter(Boolean).join(' · ')||'Doctor');

  const schedEl = document.getElementById('schedule-list');
  const patEl   = document.getElementById('patient-list-items');

  try {
    const { appointments } = await api('appointments.php');
    setEl('stat-today', appointments.length);
    setEl('stat-conf',  appointments.filter(a=>a.status==='confirmed').length);
    setEl('stat-pend',  appointments.filter(a=>a.status==='pending').length);

    if (schedEl) {
      if (!appointments.length) {
        schedEl.innerHTML='<p class="text-muted" style="font-size:.875rem">No appointments yet.</p>';
      } else {
        schedEl.innerHTML=appointments.map(a=>{
          const pending=a.status==='pending';
          const sc={confirmed:'success',declined:'danger',pending:'warn',completed:'navy'}[a.status]||'warn';
          return `<div class="glass-card appt-card" data-appt-id="${a.id}" style="margin-bottom:12px">
            <div class="flex-between mb" style="margin-bottom:8px">
              <div>
                <div class="card-title">${a.patient_name}</div>
                <small style="color:var(--text-muted)">${a.date} · ${a.slot} · ${a.spec||user.specialisation}</small>
                ${a.notes?`<div style="font-size:.8rem;color:var(--text-muted);margin-top:3px">${a.notes}</div>`:''}
              </div>
              <div class="appt-status"><span class="pill pill-${sc}">${a.status.charAt(0).toUpperCase()+a.status.slice(1)}</span></div>
            </div>
            ${pending?`
              <div class="form-group" style="margin-bottom:8px">
                <input class="form-input response-input" placeholder="Optional message to patient (e.g. please bring recent test results)" style="font-size:.82rem;padding:9px 12px">
              </div>
              <div class="flex gap-sm">
                <button class="btn btn-dark btn-sm btn-confirm"><span data-icon="check"></span> Confirm</button>
                <button class="btn btn-ghost btn-sm btn-decline"><span data-icon="x"></span> Decline</button>
                <a href="view_patient.html?pid=${a.patient_id}&appt=${a.id}" class="btn btn-glass btn-sm"><span data-icon="eye"></span> View</a>
              </div>`:
              `<a href="view_patient.html?pid=${a.patient_id}&appt=${a.id}" class="btn btn-glass btn-sm"><span data-icon="eye"></span> View Patient</a>`}
          </div>`;
        }).join('');
        renderIcons();
      }
    }

    // Unique patient list
    if (patEl) {
      const seen=new Set(); const patients=appointments.filter(a=>{if(seen.has(a.patient_id))return false;seen.add(a.patient_id);return true;});
      patEl.innerHTML=patients.length
        ? patients.map(a=>{
            const ini=(a.patient_name||'').split(' ').map(w=>w[0]).slice(0,2).join('');
            return `<a href="view_patient.html?pid=${a.patient_id}&appt=${a.id}" class="glass-card patient-row" style="display:flex;align-items:center;gap:12px;text-decoration:none;padding:14px;margin-bottom:8px">
              <div class="doc-avatar-initials" style="width:40px;height:40px;font-size:.9rem">${ini}</div>
              <div style="flex:1"><div class="card-title" style="font-size:.9rem">${a.patient_name}</div><small>Last: ${a.date}</small></div>
              <span data-icon="arrow-right" style="color:var(--text-muted)"></span>
            </a>`;
          }).join('')
        : '<p class="text-muted" style="font-size:.875rem">No patients yet.</p>';
      renderIcons();
    }
  } catch(e) {
    if(schedEl) schedEl.innerHTML=`<p class="text-muted" style="font-size:.875rem">${e.message}</p>`;
  }

  document.getElementById('patient-search')?.addEventListener('input',e=>{
    const q=e.target.value.toLowerCase();
    $$('.patient-row').forEach(row=>row.style.display=row.textContent.toLowerCase().includes(q)?'':'none');
  });

  // Confirm / Decline — delegated, calls /php/appointments.php?action=respond
  schedEl?.addEventListener('click', async e=>{
    const card=e.target.closest('.appt-card'); if(!card) return;
    const isConf=!!e.target.closest('.btn-confirm'), isDecl=!!e.target.closest('.btn-decline');
    if(!isConf&&!isDecl) return;
    const apptId=+card.dataset.apptId;
    const resp=card.querySelector('.response-input')?.value.trim()||'';
    const confirmBtn=card.querySelector('.btn-confirm'), declineBtn=card.querySelector('.btn-decline');
    if(isConf&&confirmBtn) btnLoading(confirmBtn,true);
    if(isDecl&&declineBtn) btnLoading(declineBtn,true);
    try {
      const { status, message } = await api('appointments.php?action=respond','POST',{
        appointment_id: apptId,
        status: isConf?'confirmed':'declined',
        doctor_response: resp,
      });
      // Update card in place
      card.querySelector('.appt-status').innerHTML=`<span class="pill pill-${isConf?'success':'danger'}">${isConf?'Confirmed':'Declined'}</span>`;
      card.querySelector('.form-group')?.remove();
      const btnRow=card.querySelector('.flex.gap-sm');
      if(btnRow) btnRow.outerHTML=`<a href="${card.querySelector('a')?.href||'#'}" class="btn btn-glass btn-sm"><span data-icon="eye"></span> View Patient</a>`;
      renderIcons();
      showToast(`Appointment ${status}. Patient notified.`,isConf?'success':'warn');
      // Refresh counts
      const { appointments:fresh } = await api('appointments.php');
      setEl('stat-conf',fresh.filter(a=>a.status==='confirmed').length);
      setEl('stat-pend',fresh.filter(a=>a.status==='pending').length);
    } catch(err) {
      showToast(err.message,'error');
      if(isConf&&confirmBtn) btnLoading(confirmBtn,false);
      if(isDecl&&declineBtn) btnLoading(declineBtn,false);
    }
  });
}

/* ══════════════════════════════════════════════════════════════
   16. VIEW PATIENT
══════════════════════════════════════════════════════════════ */
async function initViewPatient() {
  const user = await requirePage('doctor'); if (!user) return;
  const params = new URLSearchParams(location.search);
  const pid    = params.get('pid');
  const apptId = params.get('appt');

  // Load patient profile from DB
  try {
    const { patient } = await api(`patient.php?id=${pid}`);
    setEl('view-patient-name', patient.name);
    setEl('view-patient-initials', patient.name.split(' ').map(w=>w[0]).slice(0,2).join(''));
    setEl('patient-blood-group', patient.blood_group||'Unknown');
    // Phone links
    const phone=patient.phone||'';
    const phoneLink=document.getElementById('patient-phone-link'), waLink=document.getElementById('patient-wa-link');
    if(phoneLink) phoneLink.href='tel:'+phone;
    if(waLink)    waLink.href='https://wa.me/256'+phone.replace(/^0/,'');
    // Allergens
    const allergenWrap=document.getElementById('patient-allergens-list');
    if(allergenWrap){
      allergenWrap.innerHTML=(patient.allergens||[]).length
        ? patient.allergens.map(a=>`<span class="pill pill-danger">${a}</span>`).join('')
        : '<span class="text-muted" style="font-size:.875rem">None recorded</span>';
    }
  } catch(e) { showToast('Could not load patient profile.','error'); }

  // Appointment context
  if (apptId) {
    try {
      const { appointments } = await api('appointments.php');
      const appt = appointments.find(a=>String(a.id)===String(apptId));
      if(appt) setEl('appt-context', appt.notes||'No notes recorded.');
    } catch(_) {}
  }

  // Patient's prescription history
  const histEl=document.getElementById('patient-history-list');
  if(histEl){
    try {
      const { prescriptions } = await api(`prescriptions.php?patient_id=${pid}`);
      if(!prescriptions.length){
        histEl.innerHTML='<p class="text-muted" style="font-size:.875rem">No prescriptions on record yet.</p>';
      } else {
        histEl.innerHTML='<div class="timeline">'+prescriptions.map(rx=>`
          <div class="tl-item">
            <div class="tl-spine"><div class="tl-dot"></div><div class="tl-line"></div></div>
            <div class="tl-content glass-card">
              <div class="tl-date">${rx.created_at?.split(' ')[0]||''}</div>
              <div class="card-title">Prescription</div>
              <div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap">
                ${rx.drugs.map(d=>`<span class="pill pill-navy">${d.drug_name} — ${d.dose}</span>`).join('')}
              </div>
              ${rx.is_referral?`<div class="referral-banner" style="margin-top:10px"><span data-icon="arrow-right"></span><small>Referred to: ${rx.referral_to}</small></div>`:''}
            </div>
          </div>`).join('')+'</div>';
        renderIcons();
      }
    } catch(e){ histEl.innerHTML='<p class="text-muted" style="font-size:.875rem">Could not load history.</p>'; }
  }

  // Prescription builder
  document.getElementById('add-rx-row')?.addEventListener('click',()=>{
    document.getElementById('rx-rows')?.insertAdjacentHTML('beforeend',`
      <div class="rx-row">
        <input class="form-input" placeholder="Drug name" style="font-size:.82rem;padding:9px 12px">
        <input class="form-input" placeholder="Dose" style="font-size:.82rem;padding:9px 12px">
        <input class="form-input" placeholder="Duration" style="font-size:.82rem;padding:9px 12px">
        <button class="btn btn-ghost btn-sm" style="padding:6px 8px" onclick="this.closest('.rx-row').remove()"><span data-icon="trash"></span></button>
      </div>`);
    renderIcons();
  });

  document.getElementById('is-referral')?.addEventListener('change',function(){
    const f=document.getElementById('referral-fields'); if(f) f.style.display=this.checked?'block':'none';
  });

  const saveBtn=document.getElementById('save-prescription');
  saveBtn?.addEventListener('click', async ()=>{
    const drugs=$$('.rx-row').map(row=>{
      const ins=$$('input',row);
      return {name:ins[0]?.value.trim()||'', dose:ins[1]?.value.trim()||'', duration:ins[2]?.value.trim()||''};
    }).filter(d=>d.name);
    if(!drugs.length){showToast('Add at least one drug.','warn');return;}
    btnLoading(saveBtn,true);
    try {
      await api('prescriptions.php','POST',{
        patient_id:     parseInt(pid),
        appointment_id: apptId ? parseInt(apptId) : null,
        drugs,
        clinical_notes:  document.getElementById('clinical-notes')?.value.trim()||'',
        is_referral:     document.getElementById('is-referral')?.checked||false,
        referral_to:     document.getElementById('referral-to')?.value.trim()||'',
        referral_reason: document.getElementById('referral-reason')?.value.trim()||'',
      });
      showToast('Prescription saved. Patient has been notified.','success');
      const banner=document.getElementById('referral-banner');
      if(document.getElementById('is-referral')?.checked && banner) banner.style.display='flex';
      btnLoading(saveBtn,false);
    } catch(err){ showToast(err.message,'error'); btnLoading(saveBtn,false); }
  });
}

/* ══════════════════════════════════════════════════════════════
   17. EMERGENCY  (public — no requirePage)
══════════════════════════════════════════════════════════════ */
async function initEmergency() {
  try {
    const { user } = await api('auth.php?action=me');
    setEl('emerg-name',      user.name||'Unknown Patient');
    setEl('emerg-blood',     user.blood_group||'Unknown');
    setEl('emerg-allergens', (user.allergens||[]).join(', ')||'None recorded');
  } catch(_) {
    // Not logged in — emergency page shows placeholders
    setEl('emerg-name','Patient');
    setEl('emerg-blood','Unknown');
    setEl('emerg-allergens','None recorded');
  }
}

/* ══════════════════════════════════════════════════════════════
   18. ROUTER
══════════════════════════════════════════════════════════════ */
document.addEventListener('DOMContentLoaded', () => {
  initShared();
  const page = document.body.dataset.page;
  const routes = {
    'login':              initLogin,
    'register':           initRegister,
    'onboarding':         initOnboarding,
    'doctor-onboarding':  initDoctorOnboarding,
    'patient-dashboard':  initPatientDashboard,
    'find-doctor':        initFindDoctor,
    'book-appointment':   initBooking,
    'pharmacy':           initPharmacy,
    'patient-history':    initPatientHistory,
    'doctor-dashboard':   initDoctorDashboard,
    'view-patient':       initViewPatient,
    'emergency':          initEmergency,
  };
  routes[page]?.();
});
