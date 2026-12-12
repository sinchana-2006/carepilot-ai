import { ensureUserForPatient, hashPassword } from '../backend/auth/session.ts';
import { getDb } from '../backend/db/database.ts';
import { setFailMode } from '../backend/mock_hospital/router.ts';

function formatDateOffset(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

export function seedDatabase(reset = true): {
  departments: number;
  doctors: number;
  slots: number;
  patients: number;
  appointments: number;
} {
  const db = getDb();
  setFailMode(false);

  if (reset) {
    db.exec(`
      DELETE FROM auth_sessions;
      DELETE FROM users;
      DELETE FROM contact_inquiries;
      DELETE FROM audit_events;
      DELETE FROM notifications;
      DELETE FROM tool_executions;
      DELETE FROM escalations;
      DELETE FROM messages;
      DELETE FROM conversations;
      DELETE FROM journeys;
      DELETE FROM queue_tokens;
      DELETE FROM lab_reports;
      DELETE FROM billing_records;
      DELETE FROM appointments;
      DELETE FROM slots;
      DELETE FROM doctors;
      DELETE FROM departments;
      DELETE FROM patients;
    `);
  }

  const departments = [
    {
      id: 'dept_genmed',
      name: 'General Medicine',
      floor: 'Ground Floor',
      wing: 'Wing A',
      description: 'Primary consultations, preventive health checks, chronic condition follow-ups, and general OPD.',
    },
    {
      id: 'dept_derm',
      name: 'Dermatology',
      floor: '2nd Floor',
      wing: 'Wing B',
      description: 'Skin, hair, nail consultations, allergy patch testing, and dermatology procedures.',
    },
    {
      id: 'dept_cardio',
      name: 'Cardiology',
      floor: '3rd Floor',
      wing: 'Wing A',
      description: 'Heart consultations, ECG, Echocardiography, TMT, and post-procedure cardiac follow-ups.',
    },
    {
      id: 'dept_ortho',
      name: 'Orthopaedics',
      floor: '1st Floor',
      wing: 'Wing C',
      description: 'Bone, joint, spine consultations, sports injury reviews, cast clinic, and orthopaedic X-ray.',
    },
  ];

  const insertDept = db.prepare(
    'INSERT OR REPLACE INTO departments (id, name, floor, wing, description) VALUES (?, ?, ?, ?, ?)'
  );
  for (const d of departments) {
    insertDept.run(d.id, d.name, d.floor, d.wing, d.description);
  }

  const doctors = [
    {
      id: 'doc_arvind',
      department_id: 'dept_genmed',
      name: 'Dr. Arvind Menon',
      qualification: 'MBBS, MD (Internal Medicine)',
      languages: 'English, Hindi, Malayalam',
      fee: 700,
    },
    {
      id: 'doc_sunita',
      department_id: 'dept_genmed',
      name: 'Dr. Sunita Kulkarni',
      qualification: 'MBBS, MD (General Medicine)',
      languages: 'English, Hindi, Marathi',
      fee: 650,
    },
    {
      id: 'doc_farhan',
      department_id: 'dept_genmed',
      name: 'Dr. Farhan Siddiqui',
      qualification: 'MBBS, DNB (Family Medicine)',
      languages: 'English, Hindi, Urdu',
      fee: 600,
    },
    {
      id: 'doc_meera',
      department_id: 'dept_derm',
      name: 'Dr. Meera Nair',
      qualification: 'MBBS, MD (Dermatology)',
      languages: 'English, Hindi',
      fee: 900,
    },
    {
      id: 'doc_kavita',
      department_id: 'dept_derm',
      name: 'Dr. Kavita Deshmukh',
      qualification: 'MBBS, DDVL (Dermatology)',
      languages: 'English, Hindi, Marathi',
      fee: 850,
    },
    {
      id: 'doc_vikram',
      department_id: 'dept_cardio',
      name: 'Dr. Vikram Rao',
      qualification: 'MBBS, MD, DM (Cardiology)',
      languages: 'English, Hindi, Kannada',
      fee: 1200,
    },
    {
      id: 'doc_shweta',
      department_id: 'dept_cardio',
      name: 'Dr. Shweta Banerjee',
      qualification: 'MBBS, MD, DM (Cardiology)',
      languages: 'English, Hindi, Bengali',
      fee: 1150,
    },
    {
      id: 'doc_rohan',
      department_id: 'dept_ortho',
      name: 'Dr. Rohan Kapoor',
      qualification: 'MBBS, MS (Orthopaedics)',
      languages: 'English, Hindi, Punjabi',
      fee: 950,
    },
    {
      id: 'doc_deepak',
      department_id: 'dept_ortho',
      name: 'Dr. Deepak Shetty',
      qualification: 'MBBS, MS (Orthopaedics), Spine Fellowship',
      languages: 'English, Hindi, Kannada',
      fee: 1000,
    },
    {
      id: 'doc_neha',
      department_id: 'dept_derm',
      name: 'Dr. Neha Joshi',
      qualification: 'MBBS, MD (Dermatology & Venereology)',
      languages: 'English, Hindi',
      fee: 850,
    },
  ];

  const insertDoc = db.prepare(
    'INSERT OR REPLACE INTO doctors (id, department_id, name, qualification, languages, consultation_fee) VALUES (?, ?, ?, ?, ?, ?)'
  );
  for (const doc of doctors) {
    insertDoc.run(doc.id, doc.department_id, doc.name, doc.qualification, doc.languages, doc.fee);
  }

  const timeWindows = [
    { start: '09:30', end: '10:00' },
    { start: '10:00', end: '10:30' },
    { start: '11:00', end: '11:30' },
    { start: '14:30', end: '15:00' },
    { start: '16:00', end: '16:30' },
  ];

  const insertSlot = db.prepare(
    'INSERT OR IGNORE INTO slots (id, doctor_id, slot_date, start_time, end_time, is_booked) VALUES (?, ?, ?, ?, ?, ?)'
  );
  let slotCount = 0;
  for (let dayOffset = 0; dayOffset < 7; dayOffset++) {
    const slotDate = formatDateOffset(dayOffset);
    for (const doc of doctors) {
      for (const tw of timeWindows) {
        const slotId = `slot_${doc.id}_${slotDate}_${tw.start.replace(':', '')}`;
        const fullStart = `${slotDate}T${tw.start}:00`;
        const fullEnd = `${slotDate}T${tw.end}:00`;
        insertSlot.run(slotId, doc.id, slotDate, fullStart, fullEnd, 0);
        slotCount++;
      }
    }
  }

  const now = new Date().toISOString();
  const patients = [
    {
      id: 'pat_priya',
      name: 'Priya Sharma',
      age: 32,
      phone: '+919876544821',
      dob: '1994-03-12',
      language: 'en',
      consent: 1,
    },
    {
      id: 'pat_rajesh',
      name: 'Rajesh Verma',
      age: 48,
      phone: '+919811223344',
      dob: '1978-08-24',
      language: 'hi',
      consent: 1,
    },
    {
      id: 'pat_ananya',
      name: 'Ananya Iyer',
      age: 37,
      phone: '+919900112233',
      dob: '1989-11-05',
      language: 'en',
      consent: 1,
    },
  ];

  const insertPat = db.prepare(
    'INSERT OR REPLACE INTO patients (id, name, age, phone, dob, language, consent, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  );
  for (const p of patients) {
    insertPat.run(p.id, p.name, p.age, p.phone, p.dob, p.language, p.consent, now);
  }

  // Book Priya Sharma's Dermatology appointment tomorrow at 10:00 AM with Dr. Meera Nair
  const tomorrow = formatDateOffset(1);
  const dayAfter = formatDateOffset(2);

  const priyaSlotId = `slot_doc_meera_${tomorrow}_1000`;
  db.prepare('UPDATE slots SET is_booked = 1 WHERE id = ?').run(priyaSlotId);
  db.prepare(
    `INSERT OR REPLACE INTO appointments (id, booking_reference, patient_id, doctor_id, department_id, slot_id, status, idempotency_key, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'CONFIRMED', ?, ?, ?, ?)`
  ).run(
    'apt_priya_derm',
    'ARG-482101',
    'pat_priya',
    'doc_meera',
    'dept_derm',
    priyaSlotId,
    'seed_priya_derm',
    'Dermatology first-visit skin consultation',
    now,
    now
  );

  // Book Rajesh Verma's Cardiology follow-up day after tomorrow at 11:00 AM
  const rajeshSlotId = `slot_doc_vikram_${dayAfter}_1100`;
  db.prepare('UPDATE slots SET is_booked = 1 WHERE id = ?').run(rajeshSlotId);
  db.prepare(
    `INSERT OR REPLACE INTO appointments (id, booking_reference, patient_id, doctor_id, department_id, slot_id, status, idempotency_key, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'CONFIRMED', ?, ?, ?, ?)`
  ).run(
    'apt_rajesh_cardio',
    'ARG-334402',
    'pat_rajesh',
    'doc_vikram',
    'dept_cardio',
    rajeshSlotId,
    'seed_rajesh_cardio',
    'Routine ECG and cardiology follow-up',
    now,
    now
  );

  // Seed billing, lab reports, and queue tokens for returning patients
  db.prepare(
    `INSERT OR REPLACE INTO billing_records (id, patient_id, invoice_no, description, amount_inr, status, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run('bill_priya_1', 'pat_priya', 'INV-2026-0841', 'Dermatology Consultation (Pre-booked)', 900, 'PENDING_AT_DESK', now);

  db.prepare(
    `INSERT OR REPLACE INTO billing_records (id, patient_id, invoice_no, description, amount_inr, status, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run('bill_rajesh_1', 'pat_rajesh', 'INV-2026-0719', 'Cardiology Lipid Profile & ECG', 1850, 'PAID', now);

  db.prepare(
    `INSERT OR REPLACE INTO lab_reports (id, patient_id, report_name, status, ready_at, collection_desk)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    'rep_priya_1',
    'pat_priya',
    'Complete Blood Count & Allergy Panel',
    'READY_FOR_COLLECTION',
    formatDateOffset(0),
    'Ground Floor Diagnostics Desk B'
  );

  db.prepare(
    `INSERT OR REPLACE INTO lab_reports (id, patient_id, report_name, status, ready_at, collection_desk)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    'rep_rajesh_1',
    'pat_rajesh',
    'Fasting Lipid Profile',
    'READY_FOR_COLLECTION',
    formatDateOffset(0),
    'Ground Floor Diagnostics Desk A'
  );

  db.prepare(
    `INSERT OR REPLACE INTO queue_tokens (id, patient_id, department_id, token_number, patients_ahead, estimated_wait_mins, status)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run('q_priya_1', 'pat_priya', 'dept_derm', 'DERM-14', 2, 15, 'SCHEDULED_TOMORROW');

  db.prepare(
    `INSERT OR REPLACE INTO queue_tokens (id, patient_id, department_id, token_number, patients_ahead, estimated_wait_mins, status)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run('q_ananya_1', 'pat_ananya', 'dept_ortho', 'ORTHO-07', 3, 20, 'WAITING');

  // Seed role-based user accounts for patients & hospital staff
  for (const p of patients) {
    ensureUserForPatient({
      patientId: p.id,
      name: p.name,
      phone: p.phone,
    });
  }

  const staffPasswordHash = hashPassword('CarePilot@2026');
  const insertStaff = db.prepare(
    `INSERT OR REPLACE INTO users (id, role, email, phone, password_hash, display_name, patient_id, staff_badge, department_name, is_active, created_at)
     VALUES (?, ?, ?, NULL, ?, ?, NULL, ?, ?, 1, ?)`
  );
  insertStaff.run(
    'usr_nurse_anjali',
    'NURSE',
    'anjali.rao@aarogyahospital.org',
    staffPasswordHash,
    'Nurse Anjali Rao',
    'RN-204',
    'OPD Triage & Reception',
    now
  );
  insertStaff.run(
    'usr_admin_ops',
    'ADMIN',
    'ops.lead@aarogyahospital.org',
    staffPasswordHash,
    'Dr. Kavita Ops Lead',
    'ADM-01',
    'Hospital Operations',
    now
  );

  return {
    departments: departments.length,
    doctors: doctors.length,
    slots: slotCount,
    patients: patients.length,
    appointments: 2,
  };
}

// Run when invoked directly via CLI (`tsx data/seed.ts`)
const isDirectRun = process.argv[1]?.endsWith('seed.ts');
if (isDirectRun) {
  const result = seedDatabase(true);
  console.log('CarePilot DB seeded:', result);
}
