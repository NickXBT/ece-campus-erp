
function healStudentRecords(db) {
  if (!db) return;
  const canonicalStudentByPrn = new Map();
  const canonicalUserByPrn = new Map();
  const canonicalStudentByRollDiv = new Map();
  const canonicalUserByRollDiv = new Map();

  (INITIAL_DB.students || []).forEach(is => {
    if (!is) return;
    if (is.prn_no) canonicalStudentByPrn.set(is.prn_no.trim().toUpperCase(), is);
    const divKey = (is.division_name && is.division_name.includes('B')) ? 'B' : 'A';
    if (is.roll_no) canonicalStudentByRollDiv.set(divKey + '_' + String(parseInt(is.roll_no)), is);
  });

  (INITIAL_DB.users || []).forEach(iu => {
    if (!iu || iu.role !== 'STUDENT') return;
    if (iu.prn_no) canonicalUserByPrn.set(iu.prn_no.trim().toUpperCase(), iu);
    const divKey = (iu.division_name && iu.division_name.includes('B')) ? 'B' : 'A';
    if (iu.roll_no) canonicalUserByRollDiv.set(divKey + '_' + String(parseInt(iu.roll_no)), iu);
  });

  // Heal students strictly by PRN, then by Division + Roll
  if (db.students) {
    db.students.forEach(s => {
      if (!s) return;
      const sPrn = (s.prn_no || '').trim().toUpperCase();
      const divKey = (s.division_name && s.division_name.includes('B')) ? 'B' : 'A';
      const rollKey = s.roll_no ? (divKey + '_' + String(parseInt(s.roll_no))) : null;

      const canon = (sPrn && canonicalStudentByPrn.get(sPrn)) || (rollKey && canonicalStudentByRollDiv.get(rollKey));
      if (canon) {
        s.id = canon.id;
        s.user_id = canon.user_id;
        s.name = canon.name;
        s.prn_no = canon.prn_no;
        s.roll_no = canon.roll_no;
        s.division_name = canon.division_name;
        s.division_id = canon.division_id;
        s.batch_name = canon.batch_name;
        s.batch_id = canon.batch_id;
      }
    });
  }

  // Heal users strictly by PRN, then by Division + Roll
  if (db.users) {
    db.users.forEach(u => {
      if (!u || u.role !== 'STUDENT') return;
      const uPrn = (u.prn_no || '').trim().toUpperCase();
      const divKey = (u.division_name && u.division_name.includes('B')) ? 'B' : 'A';
      const rollKey = u.roll_no ? (divKey + '_' + String(parseInt(u.roll_no))) : null;

      const canon = (uPrn && canonicalUserByPrn.get(uPrn)) || (rollKey && canonicalUserByRollDiv.get(rollKey));
      if (canon) {
        u.id = canon.id;
        u.name = canon.name;
        u.prn_no = canon.prn_no;
        u.roll_no = canon.roll_no;
        u.division_name = canon.division_name;
        u.division_id = canon.division_id;
        u.batch_name = canon.batch_name;
        u.batch_id = canon.batch_id;
        u.username = canon.username || canon.prn_no;
      }
    });
  }
}

/**
 * Frontend API Layer for Campus ERP
 * 100% Offline-First with Google Firebase Realtime Multi-Device Synchronization
 */

const INITIAL_DB = {
  departments: [
    { id: 1, name: "Electronics & Communication Engineering", code: "ECE" }
  ],
  semesters: [
    { id: 1, department_id: 1, semester_number: 3, academic_year: "2026-2027" }
  ],
  divisions: [
    { id: 1, semester_id: 1, name: "SE(ECE)-A", capacity: 62 },
    { id: 2, semester_id: 1, name: "SE(ECE)-B", capacity: 60 }
  ],
  batches: [
    { id: 1, division_id: 1, name: "A1" },
    { id: 2, division_id: 1, name: "A2" },
    { id: 3, division_id: 1, name: "A3" },
    { id: 4, division_id: 2, name: "B1" },
    { id: 5, division_id: 2, name: "B2" },
    { id: 6, division_id: 2, name: "B3" }
  ],
  time_slots: [
    { id: 1, start_time: "08:30", end_time: "09:30", label: "08.30 TO 09.30", slot_type: "REGULAR", display_order: 1 },
    { id: 2, start_time: "09:30", end_time: "10:30", label: "09.30 TO 10.30", slot_type: "REGULAR", display_order: 2 },
    { id: 3, start_time: "10:30", end_time: "10:40", label: "SHORT BREAK 10.30-10.40", slot_type: "RECESS", is_break: 1, name: "SHORT BREAK", display_order: 3 },
    { id: 4, start_time: "10:40", end_time: "11:40", label: "10.40 TO 11.40", slot_type: "REGULAR", display_order: 4 },
    { id: 5, start_time: "11:40", end_time: "12:40", label: "11.40 TO 12.40", slot_type: "REGULAR", display_order: 5 },
    { id: 6, start_time: "12:40", end_time: "13:30", label: "LUNCH BREAK 12.40-01.30", slot_type: "RECESS", is_break: 1, name: "LUNCH BREAK", display_order: 6 },
    { id: 7, start_time: "13:30", end_time: "15:30", label: "01.30 TO 03.30", slot_type: "REGULAR", display_order: 7 }
  ],
  users: [],
  students: [],
  certificates: [],
  deleted_cert_ids: [],
  deleted_student_ids: [],
  deleted_teacher_ids: [],
  deleted_assignment_ids: [],
  assignments: [],
  assignment_submissions: [],
  activity_records: [],
  activity_subjects: [],
  password_requests: [],
  audit_logs: [],
  teachers: [],
  timetable: [
  {
    "id": 101,
    "division_id": 1,
    "day_of_week": "Monday",
    "time_slot_id": 1,
    "activity_type": "THEORY",
    "subject_name": "Fundamental of Data Science",
    "subject_code": "FDS-DD-TH-105",
    "teacher_name": "Ms. Dhanashree Dixit",
    "room_no": "Room-105"
  },
  {
    "id": 102,
    "division_id": 1,
    "day_of_week": "Monday",
    "time_slot_id": 2,
    "activity_type": "THEORY",
    "subject_name": "Signals and Systems",
    "subject_code": "SS-SS-TH-105",
    "teacher_name": "Dr. Sagar Shinde",
    "room_no": "Room-105"
  },
  {
    "id": 103,
    "division_id": 1,
    "day_of_week": "Monday",
    "time_slot_id": 4,
    "activity_type": "THEORY",
    "subject_name": "Open Elective Course",
    "subject_code": "OEC-VG-TH-107",
    "teacher_name": "Mr. Vikas T.",
    "room_no": "Room-107"
  },
  {
    "id": 104,
    "division_id": 1,
    "day_of_week": "Monday",
    "time_slot_id": 5,
    "activity_type": "THEORY",
    "subject_name": "Principles of Management & Entrepreneurship",
    "subject_code": "PME-MS-TH-107",
    "teacher_name": "Ms. Muktai Surnar",
    "room_no": "Room-107"
  },
  {
    "id": 105,
    "division_id": 1,
    "day_of_week": "Monday",
    "time_slot_id": 7,
    "activity_type": "PRACTICAL",
    "subject_name": "Semiconductor Devices & Circuits Lab",
    "subject_code": "A1-SDC-MS-SES LAB",
    "teacher_name": "Ms. Muktai Surnar",
    "room_no": "SES Lab-108",
    "batch_id": 1,
    "batch_name": "A1"
  },
  {
    "id": 106,
    "division_id": 1,
    "day_of_week": "Monday",
    "time_slot_id": 7,
    "activity_type": "PRACTICAL",
    "subject_name": "Semiconductor Devices & Circuits Lab",
    "subject_code": "A2-SDC-PP-SES LAB",
    "teacher_name": "Dr. Priyanka Patil",
    "room_no": "SES Lab-108",
    "batch_id": 2,
    "batch_name": "A2"
  },
  {
    "id": 107,
    "division_id": 1,
    "day_of_week": "Monday",
    "time_slot_id": 7,
    "activity_type": "PRACTICAL",
    "subject_name": "Data Structures & Algorithms Lab",
    "subject_code": "A3-DSA-DK-AC LAB",
    "teacher_name": "Dr. Dhanashree Kulkarni",
    "room_no": "AC Lab-112",
    "batch_id": 3,
    "batch_name": "A3"
  },
  {
    "id": 108,
    "division_id": 2,
    "day_of_week": "Monday",
    "time_slot_id": 1,
    "activity_type": "PRACTICAL",
    "subject_name": "Semiconductor Devices & Circuits Lab",
    "subject_code": "B1-SDC-MS-SES LAB",
    "teacher_name": "Ms. Muktai Surnar",
    "room_no": "SES Lab-108",
    "batch_id": 4,
    "batch_name": "B1"
  },
  {
    "id": 109,
    "division_id": 2,
    "day_of_week": "Monday",
    "time_slot_id": 1,
    "activity_type": "PRACTICAL",
    "subject_name": "Vocational & Skill Enhancement Course Lab",
    "subject_code": "B2-VSEC-SG-ID/AC LAB",
    "teacher_name": "Ms. Sujata Gaikwad",
    "room_no": "ID/AC Lab-104",
    "batch_id": 5,
    "batch_name": "B2"
  },
  {
    "id": 110,
    "division_id": 2,
    "day_of_week": "Monday",
    "time_slot_id": 1,
    "activity_type": "PRACTICAL",
    "subject_name": "Vocational & Skill Enhancement Course Lab",
    "subject_code": "B3-VSEC-SG-ID/AC LAB",
    "teacher_name": "Ms. Sujata Gaikwad",
    "room_no": "ID/AC Lab-104",
    "batch_id": 6,
    "batch_name": "B3"
  },
  {
    "id": 111,
    "division_id": 2,
    "day_of_week": "Monday",
    "time_slot_id": 4,
    "activity_type": "THEORY",
    "subject_name": "Fundamental of Data Science",
    "subject_code": "FDS-DD-TH-105",
    "teacher_name": "Ms. Dhanashree Dixit",
    "room_no": "Room-105"
  },
  {
    "id": 112,
    "division_id": 2,
    "day_of_week": "Monday",
    "time_slot_id": 5,
    "activity_type": "THEORY",
    "subject_name": "Signals and Systems",
    "subject_code": "SS-SS-TH-105",
    "teacher_name": "Dr. Sagar Shinde",
    "room_no": "Room-105"
  },
  {
    "id": 113,
    "division_id": 2,
    "day_of_week": "Monday",
    "time_slot_id": 7,
    "activity_type": "THEORY",
    "subject_name": "Value Added Course",
    "subject_code": "VEC-VF-TH-105",
    "teacher_name": "Visiting Faculty",
    "room_no": "Room-105",
    "sub_slot": 1
  },
  {
    "id": 114,
    "division_id": 2,
    "day_of_week": "Monday",
    "time_slot_id": 7,
    "activity_type": "THEORY",
    "subject_name": "Value Added Course",
    "subject_code": "VEC-VF-TH-105",
    "teacher_name": "Visiting Faculty",
    "room_no": "Room-105",
    "sub_slot": 2
  },
  {
    "id": 201,
    "division_id": 1,
    "day_of_week": "Tuesday",
    "time_slot_id": 1,
    "activity_type": "PRACTICAL",
    "subject_name": "Vocational & Skill Enhancement Course Lab",
    "subject_code": "A1-VSEC-SG-ID/AC LAB",
    "teacher_name": "Ms. Sujata Gaikwad",
    "room_no": "ID/AC Lab-104",
    "batch_id": 1,
    "batch_name": "A1"
  },
  {
    "id": 202,
    "division_id": 1,
    "day_of_week": "Tuesday",
    "time_slot_id": 1,
    "activity_type": "PRACTICAL",
    "subject_name": "Data Structures & Algorithms Lab",
    "subject_code": "A2-DSA-DD-AC LAB",
    "teacher_name": "Ms. Dhanashree Dixit",
    "room_no": "AC Lab-112",
    "batch_id": 2,
    "batch_name": "A2"
  },
  {
    "id": 203,
    "division_id": 1,
    "day_of_week": "Tuesday",
    "time_slot_id": 1,
    "activity_type": "PRACTICAL",
    "subject_name": "Vocational & Skill Enhancement Course Lab",
    "subject_code": "A3-VSEC-SG-ID/AC LAB",
    "teacher_name": "Ms. Sujata Gaikwad",
    "room_no": "ID/AC Lab-104",
    "batch_id": 3,
    "batch_name": "A3"
  },
  {
    "id": 204,
    "division_id": 1,
    "day_of_week": "Tuesday",
    "time_slot_id": 4,
    "activity_type": "THEORY",
    "subject_name": "Fundamental of Data Science",
    "subject_code": "FDS-DD-TH-105",
    "teacher_name": "Ms. Dhanashree Dixit",
    "room_no": "Room-105"
  },
  {
    "id": 205,
    "division_id": 1,
    "day_of_week": "Tuesday",
    "time_slot_id": 5,
    "activity_type": "THEORY",
    "subject_name": "Open Elective Course",
    "subject_code": "OEC-VG-TH-105",
    "teacher_name": "Mr. Vikas T.",
    "room_no": "Room-105"
  },
  {
    "id": 206,
    "division_id": 1,
    "day_of_week": "Tuesday",
    "time_slot_id": 7,
    "activity_type": "THEORY",
    "subject_name": "Value Added Course",
    "subject_code": "VEC-VF-TH-105",
    "teacher_name": "Visiting Faculty",
    "room_no": "Room-105",
    "sub_slot": 1
  },
  {
    "id": 207,
    "division_id": 1,
    "day_of_week": "Tuesday",
    "time_slot_id": 7,
    "activity_type": "THEORY",
    "subject_name": "Value Added Course",
    "subject_code": "VEC-VF-TH-105",
    "teacher_name": "Visiting Faculty",
    "room_no": "Room-105",
    "sub_slot": 2
  },
  {
    "id": 208,
    "division_id": 2,
    "day_of_week": "Tuesday",
    "time_slot_id": 1,
    "activity_type": "THEORY",
    "subject_name": "Open Elective Course",
    "subject_code": "OEC-VG-TH-105",
    "teacher_name": "Mr. Vikas T.",
    "room_no": "Room-105"
  },
  {
    "id": 209,
    "division_id": 2,
    "day_of_week": "Tuesday",
    "time_slot_id": 2,
    "activity_type": "THEORY",
    "subject_name": "Data Structures and Algorithms",
    "subject_code": "DS-DK-TH-105",
    "teacher_name": "Dr. Dhanashree Kulkarni",
    "room_no": "Room-105"
  },
  {
    "id": 210,
    "division_id": 2,
    "day_of_week": "Tuesday",
    "time_slot_id": 4,
    "activity_type": "THEORY",
    "subject_name": "Principles of Management & Entrepreneurship",
    "subject_code": "PME-MS-TH-107",
    "teacher_name": "Ms. Muktai Surnar",
    "room_no": "Room-107"
  },
  {
    "id": 211,
    "division_id": 2,
    "day_of_week": "Tuesday",
    "time_slot_id": 5,
    "activity_type": "THEORY",
    "subject_name": "Semiconductor Devices & Circuits",
    "subject_code": "SDC-PP-TH-107",
    "teacher_name": "Dr. Priyanka Patil",
    "room_no": "Room-107"
  },
  {
    "id": 212,
    "division_id": 2,
    "day_of_week": "Tuesday",
    "time_slot_id": 7,
    "activity_type": "PRACTICAL",
    "subject_name": "Data Structures & Algorithms Lab",
    "subject_code": "B1-DSA-DK-AC LAB",
    "teacher_name": "Dr. Dhanashree Kulkarni",
    "room_no": "AC Lab-112",
    "batch_id": 4,
    "batch_name": "B1"
  },
  {
    "id": 213,
    "division_id": 2,
    "day_of_week": "Tuesday",
    "time_slot_id": 7,
    "activity_type": "PRACTICAL",
    "subject_name": "Data Structures & Algorithms Lab",
    "subject_code": "B2-DSA-DK-AC LAB",
    "teacher_name": "Dr. Dhanashree Kulkarni",
    "room_no": "AC Lab-112",
    "batch_id": 5,
    "batch_name": "B2"
  },
  {
    "id": 214,
    "division_id": 2,
    "day_of_week": "Tuesday",
    "time_slot_id": 7,
    "activity_type": "PRACTICAL",
    "subject_name": "Vocational & Skill Enhancement Course Lab",
    "subject_code": "B3-VSEC-SG/DD-ID/AC LAB",
    "teacher_name": "Ms. Sujata Gaikwad / Ms. Dhanashree Dixit",
    "room_no": "ID/AC Lab-104",
    "batch_id": 6,
    "batch_name": "B3"
  },
  {
    "id": 301,
    "division_id": 1,
    "day_of_week": "Wednesday",
    "time_slot_id": 1,
    "activity_type": "THEORY",
    "subject_name": "Open Elective Course",
    "subject_code": "OEC-VG-TH-105",
    "teacher_name": "Mr. Vikas T.",
    "room_no": "Room-105"
  },
  {
    "id": 302,
    "division_id": 1,
    "day_of_week": "Wednesday",
    "time_slot_id": 2,
    "activity_type": "THEORY",
    "subject_name": "Data Structures and Algorithms",
    "subject_code": "DS-DK-TH-105",
    "teacher_name": "Dr. Dhanashree Kulkarni",
    "room_no": "Room-105"
  },
  {
    "id": 303,
    "division_id": 1,
    "day_of_week": "Wednesday",
    "time_slot_id": 4,
    "activity_type": "PRACTICAL",
    "subject_name": "Vocational & Skill Enhancement Course Lab",
    "subject_code": "A1-VSEC-SG/DD-ID/AC LAB",
    "teacher_name": "Ms. Sujata Gaikwad",
    "room_no": "ID/AC Lab-104",
    "batch_id": 1,
    "batch_name": "A1"
  },
  {
    "id": 304,
    "division_id": 1,
    "day_of_week": "Wednesday",
    "time_slot_id": 4,
    "activity_type": "PRACTICAL",
    "subject_name": "Vocational & Skill Enhancement Course Lab",
    "subject_code": "A2-VSEC-SG/DD-ID/AC LAB",
    "teacher_name": "Ms. Sujata Gaikwad",
    "room_no": "ID/AC Lab-104",
    "batch_id": 2,
    "batch_name": "A2"
  },
  {
    "id": 305,
    "division_id": 1,
    "day_of_week": "Wednesday",
    "time_slot_id": 4,
    "activity_type": "PRACTICAL",
    "subject_name": "Semiconductor Devices & Circuits Lab",
    "subject_code": "A3-SDC-MS-SES LAB",
    "teacher_name": "Ms. Muktai Surnar",
    "room_no": "SES Lab-108",
    "batch_id": 3,
    "batch_name": "A3"
  },
  {
    "id": 306,
    "division_id": 1,
    "day_of_week": "Wednesday",
    "time_slot_id": 7,
    "activity_type": "PRACTICAL",
    "subject_name": "Data Structures & Algorithms Lab",
    "subject_code": "A1-DSA-MS-AC LAB",
    "teacher_name": "Ms. Muktai Surnar",
    "room_no": "AC Lab-112",
    "batch_id": 1,
    "batch_name": "A1"
  },
  {
    "id": 307,
    "division_id": 1,
    "day_of_week": "Wednesday",
    "time_slot_id": 7,
    "activity_type": "PRACTICAL",
    "subject_name": "Data Structures & Algorithms Lab",
    "subject_code": "A2-DSA-MS-AC LAB",
    "teacher_name": "Ms. Muktai Surnar",
    "room_no": "AC Lab-112",
    "batch_id": 2,
    "batch_name": "A2"
  },
  {
    "id": 308,
    "division_id": 1,
    "day_of_week": "Wednesday",
    "time_slot_id": 7,
    "activity_type": "PRACTICAL",
    "subject_name": "Semiconductor Devices & Circuits Lab",
    "subject_code": "A3-SDC-PP-SES LAB",
    "teacher_name": "Dr. Priyanka Patil",
    "room_no": "SES Lab-108",
    "batch_id": 3,
    "batch_name": "A3"
  },
  {
    "id": 309,
    "division_id": 2,
    "day_of_week": "Wednesday",
    "time_slot_id": 1,
    "activity_type": "PRACTICAL",
    "subject_name": "Vocational & Skill Enhancement Course Lab",
    "subject_code": "B1-VSEC-SG-ID/AC LAB",
    "teacher_name": "Ms. Sujata Gaikwad",
    "room_no": "ID/AC Lab-104",
    "batch_id": 4,
    "batch_name": "B1"
  },
  {
    "id": 310,
    "division_id": 2,
    "day_of_week": "Wednesday",
    "time_slot_id": 1,
    "activity_type": "PRACTICAL",
    "subject_name": "Vocational & Skill Enhancement Course Lab",
    "subject_code": "B2-VSEC-SG-ID/AC LAB",
    "teacher_name": "Ms. Sujata Gaikwad",
    "room_no": "ID/AC Lab-104",
    "batch_id": 5,
    "batch_name": "B2"
  },
  {
    "id": 311,
    "division_id": 2,
    "day_of_week": "Wednesday",
    "time_slot_id": 1,
    "activity_type": "PRACTICAL",
    "subject_name": "Semiconductor Devices & Circuits Lab",
    "subject_code": "B3-SDC-MS-SES LAB",
    "teacher_name": "Ms. Muktai Surnar",
    "room_no": "SES Lab-108",
    "batch_id": 6,
    "batch_name": "B3"
  },
  {
    "id": 312,
    "division_id": 2,
    "day_of_week": "Wednesday",
    "time_slot_id": 4,
    "activity_type": "THEORY",
    "subject_name": "Open Elective Course (Tutorial)",
    "subject_code": "OEC-VG-TUT-107",
    "teacher_name": "Mr. Vikas T.",
    "room_no": "Room-107"
  },
  {
    "id": 313,
    "division_id": 2,
    "day_of_week": "Wednesday",
    "time_slot_id": 5,
    "activity_type": "THEORY",
    "subject_name": "Semiconductor Devices & Circuits",
    "subject_code": "SDC-PP-TH-105",
    "teacher_name": "Dr. Priyanka Patil",
    "room_no": "Room-105"
  },
  {
    "id": 314,
    "division_id": 2,
    "day_of_week": "Wednesday",
    "time_slot_id": 7,
    "activity_type": "THEORY",
    "subject_name": "Library",
    "subject_code": "Library",
    "teacher_name": "Faculty",
    "room_no": "Central Library"
  },
  {
    "id": 401,
    "division_id": 1,
    "day_of_week": "Thursday",
    "time_slot_id": 1,
    "activity_type": "THEORY",
    "subject_name": "Semiconductor Devices & Circuits",
    "subject_code": "SDC-PP-TH-105",
    "teacher_name": "Dr. Priyanka Patil",
    "room_no": "Room-105"
  },
  {
    "id": 402,
    "division_id": 1,
    "day_of_week": "Thursday",
    "time_slot_id": 2,
    "activity_type": "THEORY",
    "subject_name": "Signals and Systems",
    "subject_code": "SS-SS-TH-105",
    "teacher_name": "Dr. Sagar Shinde",
    "room_no": "Room-105"
  },
  {
    "id": 403,
    "division_id": 1,
    "day_of_week": "Thursday",
    "time_slot_id": 4,
    "activity_type": "PRACTICAL",
    "subject_name": "Semiconductor Devices & Circuits Lab",
    "subject_code": "A1-SDC-PP-SES LAB",
    "teacher_name": "Dr. Priyanka Patil",
    "room_no": "SES Lab-108",
    "batch_id": 1,
    "batch_name": "A1"
  },
  {
    "id": 404,
    "division_id": 1,
    "day_of_week": "Thursday",
    "time_slot_id": 4,
    "activity_type": "PRACTICAL",
    "subject_name": "Semiconductor Devices & Circuits Lab",
    "subject_code": "A2-SDC-MS-SES LAB",
    "teacher_name": "Ms. Muktai Surnar",
    "room_no": "SES Lab-108",
    "batch_id": 2,
    "batch_name": "A2"
  },
  {
    "id": 405,
    "division_id": 1,
    "day_of_week": "Thursday",
    "time_slot_id": 4,
    "activity_type": "PRACTICAL",
    "subject_name": "Data Structures & Algorithms Lab",
    "subject_code": "A3-DSA-DD-AD LAB",
    "teacher_name": "Ms. Dhanashree Dixit",
    "room_no": "AC Lab-112",
    "batch_id": 3,
    "batch_name": "A3"
  },
  {
    "id": 406,
    "division_id": 1,
    "day_of_week": "Thursday",
    "time_slot_id": 7,
    "activity_type": "THEORY",
    "subject_name": "Open Elective Course",
    "subject_code": "OEC-VG-TH-105",
    "teacher_name": "Mr. Vikas T.",
    "room_no": "Room-105",
    "sub_slot": 1
  },
  {
    "id": 407,
    "division_id": 1,
    "day_of_week": "Thursday",
    "time_slot_id": 7,
    "activity_type": "THEORY",
    "subject_name": "Principles of Management & Entrepreneurship",
    "subject_code": "PME-MS-TH-107",
    "teacher_name": "Ms. Muktai Surnar",
    "room_no": "Room-107",
    "sub_slot": 2
  },
  {
    "id": 408,
    "division_id": 2,
    "day_of_week": "Thursday",
    "time_slot_id": 1,
    "activity_type": "PRACTICAL",
    "subject_name": "Vocational & Skill Enhancement Course Lab",
    "subject_code": "B1-VSEC-SG-ID/AC LAB",
    "teacher_name": "Ms. Sujata Gaikwad",
    "room_no": "ID/AC Lab-104",
    "batch_id": 4,
    "batch_name": "B1"
  },
  {
    "id": 409,
    "division_id": 2,
    "day_of_week": "Thursday",
    "time_slot_id": 1,
    "activity_type": "PRACTICAL",
    "subject_name": "Semiconductor Devices & Circuits Lab",
    "subject_code": "B2-SDC-MS-SES LAB",
    "teacher_name": "Ms. Muktai Surnar",
    "room_no": "SES Lab-108",
    "batch_id": 5,
    "batch_name": "B2"
  },
  {
    "id": 410,
    "division_id": 2,
    "day_of_week": "Thursday",
    "time_slot_id": 1,
    "activity_type": "PRACTICAL",
    "subject_name": "Data Structures & Algorithms Lab",
    "subject_code": "B3-DSA-DD-ID LAB",
    "teacher_name": "Ms. Dhanashree Dixit",
    "room_no": "ID Lab-104",
    "batch_id": 6,
    "batch_name": "B3"
  },
  {
    "id": 411,
    "division_id": 2,
    "day_of_week": "Thursday",
    "time_slot_id": 4,
    "activity_type": "THEORY",
    "subject_name": "Data Structures and Algorithms",
    "subject_code": "DS-DK-TH-105",
    "teacher_name": "Dr. Dhanashree Kulkarni",
    "room_no": "Room-105"
  },
  {
    "id": 412,
    "division_id": 2,
    "day_of_week": "Thursday",
    "time_slot_id": 5,
    "activity_type": "THEORY",
    "subject_name": "Open Elective Course (Tutorial)",
    "subject_code": "OEC-VG-TUT-105",
    "teacher_name": "Mr. Vikas T.",
    "room_no": "Room-105"
  },
  {
    "id": 413,
    "division_id": 2,
    "day_of_week": "Thursday",
    "time_slot_id": 7,
    "activity_type": "PRACTICAL",
    "subject_name": "Semiconductor Devices & Circuits Lab",
    "subject_code": "B1-SDC-PP-SES LAB",
    "teacher_name": "Dr. Priyanka Patil",
    "room_no": "SES Lab-108",
    "batch_id": 4,
    "batch_name": "B1"
  },
  {
    "id": 414,
    "division_id": 2,
    "day_of_week": "Thursday",
    "time_slot_id": 7,
    "activity_type": "PRACTICAL",
    "subject_name": "Data Structures & Algorithms Lab",
    "subject_code": "B2-DSA-MS-SG AC LAB",
    "teacher_name": "Ms. Muktai Surnar / Ms. Sujata Gaikwad",
    "room_no": "AC Lab-112",
    "batch_id": 5,
    "batch_name": "B2"
  },
  {
    "id": 415,
    "division_id": 2,
    "day_of_week": "Thursday",
    "time_slot_id": 7,
    "activity_type": "PRACTICAL",
    "subject_name": "Semiconductor Devices & Circuits Lab",
    "subject_code": "B3-SDC-PP-SES LAB",
    "teacher_name": "Dr. Priyanka Patil",
    "room_no": "SES Lab-108",
    "batch_id": 6,
    "batch_name": "B3"
  },
  {
    "id": 501,
    "division_id": 1,
    "day_of_week": "Friday",
    "time_slot_id": 1,
    "activity_type": "PRACTICAL",
    "subject_name": "Data Structures & Algorithms Lab",
    "subject_code": "A1-DSA-DD-ID LAB",
    "teacher_name": "Ms. Dhanashree Dixit",
    "room_no": "ID Lab-104",
    "batch_id": 1,
    "batch_name": "A1"
  },
  {
    "id": 502,
    "division_id": 1,
    "day_of_week": "Friday",
    "time_slot_id": 1,
    "activity_type": "PRACTICAL",
    "subject_name": "Vocational & Skill Enhancement Course Lab",
    "subject_code": "A2-VSEC-SG-ID/AC LAB",
    "teacher_name": "Ms. Sujata Gaikwad",
    "room_no": "ID/AC Lab-104",
    "batch_id": 2,
    "batch_name": "A2"
  },
  {
    "id": 503,
    "division_id": 1,
    "day_of_week": "Friday",
    "time_slot_id": 1,
    "activity_type": "PRACTICAL",
    "subject_name": "Vocational & Skill Enhancement Course Lab",
    "subject_code": "A3-VSEC-SG-ID/AC LAB",
    "teacher_name": "Ms. Sujata Gaikwad",
    "room_no": "ID/AC Lab-104",
    "batch_id": 3,
    "batch_name": "A3"
  },
  {
    "id": 504,
    "division_id": 1,
    "day_of_week": "Friday",
    "time_slot_id": 4,
    "activity_type": "THEORY",
    "subject_name": "Data Structures and Algorithms",
    "subject_code": "DS-DK-TH-107",
    "teacher_name": "Dr. Dhanashree Kulkarni",
    "room_no": "Room-107"
  },
  {
    "id": 505,
    "division_id": 1,
    "day_of_week": "Friday",
    "time_slot_id": 5,
    "activity_type": "THEORY",
    "subject_name": "Fundamental of Data Science",
    "subject_code": "FDS-DD-TH-105",
    "teacher_name": "Ms. Dhanashree Dixit",
    "room_no": "Room-105"
  },
  {
    "id": 506,
    "division_id": 1,
    "day_of_week": "Friday",
    "time_slot_id": 7,
    "activity_type": "THEORY",
    "subject_name": "Library",
    "subject_code": "Library",
    "teacher_name": "Faculty",
    "room_no": "Central Library"
  },
  {
    "id": 507,
    "division_id": 2,
    "day_of_week": "Friday",
    "time_slot_id": 1,
    "activity_type": "THEORY",
    "subject_name": "Open Elective Course",
    "subject_code": "OEC-VG-TH-105",
    "teacher_name": "Mr. Vikas T.",
    "room_no": "Room-105"
  },
  {
    "id": 508,
    "division_id": 2,
    "day_of_week": "Friday",
    "time_slot_id": 2,
    "activity_type": "THEORY",
    "subject_name": "Signals and Systems",
    "subject_code": "SS-SS-TH-105",
    "teacher_name": "Dr. Sagar Shinde",
    "room_no": "Room-105"
  },
  {
    "id": 509,
    "division_id": 2,
    "day_of_week": "Friday",
    "time_slot_id": 4,
    "activity_type": "THEORY",
    "subject_name": "Semiconductor Devices & Circuits",
    "subject_code": "SDC-PP-TH-105",
    "teacher_name": "Dr. Priyanka Patil",
    "room_no": "Room-105"
  },
  {
    "id": 510,
    "division_id": 2,
    "day_of_week": "Friday",
    "time_slot_id": 5,
    "activity_type": "THEORY",
    "subject_name": "Principles of Management & Entrepreneurship",
    "subject_code": "PME-MS-TH-107",
    "teacher_name": "Ms. Muktai Surnar",
    "room_no": "Room-107"
  },
  {
    "id": 511,
    "division_id": 2,
    "day_of_week": "Friday",
    "time_slot_id": 7,
    "activity_type": "PRACTICAL",
    "subject_name": "Data Structures & Algorithms Lab",
    "subject_code": "B1-DSA-DK-AC LAB",
    "teacher_name": "Dr. Dhanashree Kulkarni",
    "room_no": "AC Lab-112",
    "batch_id": 4,
    "batch_name": "B1"
  },
  {
    "id": 512,
    "division_id": 2,
    "day_of_week": "Friday",
    "time_slot_id": 7,
    "activity_type": "PRACTICAL",
    "subject_name": "Semiconductor Devices & Circuits Lab",
    "subject_code": "B2-SDC-PP-SES LAB",
    "teacher_name": "Dr. Priyanka Patil",
    "room_no": "SES Lab-108",
    "batch_id": 5,
    "batch_name": "B5"
  },
  {
    "id": 513,
    "division_id": 2,
    "day_of_week": "Friday",
    "time_slot_id": 7,
    "activity_type": "PRACTICAL",
    "subject_name": "Data Structures & Algorithms Lab",
    "subject_code": "B3-DSA-SG-AC LAB",
    "teacher_name": "Ms. Sujata Gaikwad",
    "room_no": "AC Lab-112",
    "batch_id": 6,
    "batch_name": "B3"
  }
]
};

// Remove legacy ERP caches without clearing unrelated preferences.
try {
  for (const key of ['ece_campus_db_v900004_canonical_fixed','ece_campus_db_v900001_cloud_firebase_certs_only','ece_campus_db_v900002_prn_first_fixed','campus_erp_db']) {
    localStorage.removeItem(key);
  }
} catch {}

// Real File Upload Helper supporting PDF, DOC, DOCX, PPT, PPTX, XLS, XLSX, TXT, ZIP, Images
async function uploadAssignmentFile(file) {
  if (!file) return { file_url: '', file_name: '', file_size: 0, file_type: '', storage_path: '' };

  const MAX_BYTES = 25 * 1024 * 1024; // 25 MB
  if (file.size > MAX_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
    throw new Error(`File size (${sizeMb} MB) exceeds maximum allowed limit of 25 MB. Please choose a smaller file.`);
  }

  const allowedExts = ['.pdf', '.doc', '.docx', '.ppt', '.pptx', '.xls', '.xlsx', '.txt', '.zip', '.png', '.jpg', '.jpeg'];
  const fileNameLower = (file.name || '').toLowerCase();
  const hasValidExt = allowedExts.some(ext => fileNameLower.endsWith(ext));
  if (!hasValidExt) {
    throw new Error(`Unsupported file type (${file.name}). Supported formats: PDF, Word (DOC/DOCX), PowerPoint (PPT/PPTX), Excel (XLS/XLSX), Text (TXT), and ZIP.`);
  }

  const sanitizedName = (file.name || 'document.pdf').replace(/[^a-zA-Z0-9._-]/g, '_');
  const timestamp = Date.now();
  const storagePath = 'assignments/' + timestamp + '_' + sanitizedName;

  // Instant Base64 Data URL conversion (survives page reloads, server restarts, cloud sync)
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve({
        file_url: reader.result,
        file_name: file.name,
        file_size: file.size,
        file_type: file.type || 'application/octet-stream',
        storage_path: storagePath
      });
    };
    reader.onerror = (e) => reject(new Error('Failed to read file from disk: ' + (e.message || e)));
    reader.readAsDataURL(file);
  });
}
if (typeof window !== 'undefined') {
  window.uploadAssignmentFile = uploadAssignmentFile;
}

// Authenticated snapshots live in memory only. The existing foreground heartbeat
// revalidates a single session-scoped response instead of polling each collection.
let g_cloudDB = null;
let snapshotToken = '', revision = '', lastRead = 0, inflight = null, generation = 0;

function erpToken() {
  return localStorage.getItem('auth_token') || sessionStorage.getItem('auth_token') || '';
}
function invalidateSession() {
  snapshotToken = erpToken();
  g_cloudDB = null;
  inflight = null;
  revision = '';
  lastRead = 0;
  generation++;
}
function getLocalDB() {
  if (snapshotToken !== erpToken()) invalidateSession();
  if (!g_cloudDB) g_cloudDB = JSON.parse(JSON.stringify(INITIAL_DB));
  return g_cloudDB;
}
function saveLocalDB(db) {
  if (db && erpToken() === snapshotToken) g_cloudDB = db;
}
async function erpFetch(path, options = {}) {
  if (!path.startsWith('/api/')) throw new Error('Unknown service');
  const token = erpToken();
  const headers = new Headers(options.headers);
  if (token) headers.set('Authorization', 'Bearer ' + token);
  const response = await fetch(path, { ...options, credentials: 'same-origin',
    mode: 'same-origin', redirect: 'error', cache: 'no-store', headers });
  if (token !== erpToken()) throw new Error('Session changed.');
  if (response.status === 304) return response;
  if (!response.ok) {
    if (response.status === 401 && token) setSessionUser(null);
    const error = await response.json().catch(() => ({}));
    throw new Error(error?.message || 'Unable to complete the request. Please try again.');
  }
  return response;
}
async function erpWrite(path, method, data) {
  const token = erpToken();
  try {
    const r = await erpFetch(path, { method, headers: {'Content-Type':'application/json'},
      body: data === undefined ? undefined : JSON.stringify(data) });
    const result = r.status === 204 ? null : await r.json();
    if (result?.success === false) throw new Error(result.message || 'Save failed.');
    return result;
  } catch (err) {
    if (token === erpToken()) invalidateSession();
    throw err;
  } finally {
    if (token === erpToken()) {
      generation++;
      inflight = null;
      revision = '';
      lastRead = 0;
    }
  }
}
function saveRecord(node, key, method, data) {
  const suffix = key == null ? '' : '/' + encodeURIComponent(String(key));
  return erpWrite('/api/records/' + node + suffix, method, data);
}
function safeEmailKey(email) {
  return email.trim().toLowerCase().replace(/@/g, '_at_').replace(/[^a-zA-Z0-9_]/g, '_');
}
async function fetchCloudDB(force = false) {
  const previous = getLocalDB();
  if (!snapshotToken || (lastRead && Date.now() - lastRead < (force ? 400 : 1500))) return previous;
  if (inflight) return inflight;
  const epoch = generation;
  const wasLoaded = !!lastRead;
  const read = (async () => {
    const response = await erpFetch('/api/sync', {
      headers: revision ? {'If-None-Match':revision} : {}
    });
    if (epoch !== generation) return getLocalDB();
    if (response.status === 304) {
      lastRead = Date.now();
      return previous;
    }
    const { db } = await response.json();
    if (epoch !== generation || snapshotToken !== erpToken()) return getLocalDB();
    if (!db || !Array.isArray(db.students) || !Array.isArray(db.certificates)) {
      throw new Error('Invalid ERP response.');
    }
    const next = { ...JSON.parse(JSON.stringify(INITIAL_DB)), ...db };
    next.users = next.students.map(s => ({
      ...s, id: s.user_id ?? s.id, student_id: s.id, username: s.prn_no, role: 'STUDENT'
    })).concat(next.teachers.map(t => ({
      ...t, id: t.user_id ?? t.id, username:t.teacher_id_code,
      role: t.teacher_id_code === 'HOD101' ? 'HOD' : 'TEACHER'
    })));
    const changed = wasLoaded ? ['certificates','teachers','students','assignments','assignment_submissions']
      .filter(key => JSON.stringify(previous[key]) !== JSON.stringify(next[key])) : [];
    g_cloudDB = next;
    lastRead = Date.now();
    revision = response.headers.get('ETag') || '';
    if (changed.length && typeof App !== 'undefined' && App.onRealtimeUpdate) {
      queueMicrotask(() => {
        if (epoch !== generation) return;
        for (const key of changed) Promise.resolve(App.onRealtimeUpdate(key)).catch(() => {});
      });
    }
    return next;
  })();
  inflight = read;
  try { return await read; }
  finally { if (inflight === read) inflight = null; }
}
function getSessionUser() {
  try {
    return JSON.parse(localStorage.getItem('ece_session_user') || sessionStorage.getItem('ece_session_user') || 'null');
  } catch { return null; }
}
function setSessionUser(user) {
  for (const store of [localStorage,sessionStorage]) {
    if (user) {
      const { password, password_hash, new_password, hod_pin, ...profile } = user;
      store.setItem('ece_session_user',JSON.stringify(profile));
    } else {
      store.removeItem('ece_session_user');
      store.removeItem('auth_token');
    }
  }
  if (!user || erpToken() !== snapshotToken) invalidateSession();
}
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('storage', e => {
    if (e.key === 'auth_token' && snapshotToken !== erpToken()) {
      invalidateSession();
      window.location.reload();
    }
  });
}



function findCurrentStudent(db, currentUser) {
  if (!currentUser || currentUser.role === 'HOD' || currentUser.role === 'TEACHER') return null;
  const normEmail = (currentUser.email || '').trim().toLowerCase();
  const normPrn = (currentUser.prn_no || '').trim().toUpperCase();
  const normUsername = (currentUser.username || '').trim().toUpperCase();
  const curUserId = currentUser.user_id;
  const curStudentId = currentUser.student_id;

  // 1. Authoritative PRN match (100% unique per student)
  if (normPrn && normPrn !== 'N/A' && !normPrn.startsWith('PRN-')) {
    const pMatch = (db.students || []).find(s => s && s.prn_no && s.prn_no.trim().toUpperCase() === normPrn);
    if (pMatch) return pMatch;
  }
  // 2. Authoritative student_id match (if explicitly set)
  if (curStudentId) {
    const idMatch = (db.students || []).find(s => s && String(s.id) === String(curStudentId));
    if (idMatch && (!normPrn || !idMatch.prn_no || idMatch.prn_no.toUpperCase() === normPrn)) return idMatch;
  }
  // 3. Authoritative user_id match
  if (curUserId) {
    const uMatch = (db.students || []).find(s => s && s.user_id && String(s.user_id) === String(curUserId));
    if (uMatch && (!normPrn || !uMatch.prn_no || uMatch.prn_no.toUpperCase() === normPrn)) return uMatch;
  }
  // 4. Personal Email match
  if (normEmail && normEmail.length > 4 && normEmail.includes('@') && !normEmail.endsWith('@campus.edu')) {
    const eMatch = (db.students || []).find(s => s && s.email && s.email.trim().toLowerCase() === normEmail);
    if (eMatch) return eMatch;
  }
  // 5. Username match
  if (normUsername && normUsername.length > 2 && !normUsername.startsWith('PRN-')) {
    const unMatch = (db.students || []).find(s => s && s.username && s.username.trim().toUpperCase() === normUsername);
    if (unMatch) return unMatch;
  }
  return null;
}

// Helper: Resolve exact subject column code for attendance increments
function resolveSubjectCategory(subjectName = '', subjectCode = '', activityType = '') {
  const norm = (subjectName + ' ' + subjectCode + ' ' + activityType).toUpperCase();

  if (norm.includes('SDC LAB') || (norm.includes('SEMICONDUCTOR') && (norm.includes('LAB') || norm.includes('PRACTICAL')))) return 'SDC_LAB';
  if (norm.includes('DSA LAB') || (norm.includes('DATA STRUCTURES') && (norm.includes('LAB') || norm.includes('PRACTICAL')))) return 'DSA_LAB';
  if (norm.includes('VSEC') || norm.includes('VOCATIONAL') || (norm.includes('SKILL') && norm.includes('LAB'))) return 'VSEC_LAB';

  if (norm.includes('DATA SCIENCE') || norm.includes('FDS-') || norm.includes('FDS_TH')) return 'FDS_TH';
  if (norm.includes('SIGNALS') || norm.includes('SS-') || norm.includes('SS_TH')) return 'SS_TH';
  if (norm.includes('DATA STRUCTURES') || norm.includes('DSA-') || norm.includes('DSA_TH') || (norm.includes('DS-') && !norm.includes('FDS-'))) return 'DSA_TH';
  if (norm.includes('SEMICONDUCTOR') || norm.includes('SDC-') || norm.includes('SDC_TH')) return 'SDC_TH';
  if (norm.includes('MANAGEMENT') || norm.includes('PME-') || norm.includes('PME_TH')) return 'PME_TH';
  if (norm.includes('ELECTIVE') || norm.includes('OEC-') || norm.includes('OEC_TH')) return 'OEC_TH';
  if (norm.includes('VALUE') || norm.includes('VEC-') || norm.includes('VEC_TH')) return 'VEC_TH';

  return 'SS_TH';
}

const API = {
  async request(endpoint, options = {}) {
    const method = options.method || 'GET';
    const body = options.body ? (typeof options.body === 'string' ? JSON.parse(options.body) : options.body) : {};
    const publicRequest = ['/api/auth/login','/api/auth/register-student','/api/auth/logout','/api/auth/request-password-reset'].includes(endpoint);
    if (!publicRequest && !erpToken() && endpoint !== '/api/auth/me') throw new Error('Please sign in.');
    const db = publicRequest ? getLocalDB() : await fetchCloudDB();
    const currentUser = getSessionUser();

    // 1. GET /api/auth/me
    if (endpoint === '/api/auth/me' && method === 'GET') {
      if (currentUser?.status === 'PENDING_APPROVAL' && !erpToken()) return {user:currentUser,profile:currentUser};
      if (!currentUser || !erpToken()) throw new Error('Not authenticated');
      const me = await (await erpFetch('/api/auth/me')).json();
      if (!me.success || me.role !== currentUser.role) {
        setSessionUser(null);
        throw new Error('Session expired. Please log in again.');
      }
      const validUser = { ...currentUser, role: me.role, prn_no: me.prn_no || currentUser.prn_no };

      const student = findCurrentStudent(db, validUser);
      if (student && student.name && validUser.role === 'STUDENT') {
        validUser.name = student.name;
        validUser.roll_no = student.roll_no;
        validUser.prn_no = student.prn_no;
        validUser.division_name = student.division_name;
        validUser.batch_name = student.batch_name;
      }
      if (validUser.role === 'HOD' || validUser.role === 'TEACHER') {
        const teacher = (db.teachers || []).find(t => (validUser.id && t.user_id == validUser.id) || (validUser.email && t.email && t.email.toLowerCase() === validUser.email.toLowerCase()) || (validUser.username && t.teacher_id_code && t.teacher_id_code.toUpperCase() === validUser.username.toUpperCase()));
        const profile = teacher || validUser;
        if (teacher && teacher.name) {
          validUser.name = teacher.name;
          profile.name = teacher.name;
        }
        return { user: validUser, profile: profile };
      }
      return { user: validUser, profile: student || validUser };
    }

    // 2. POST /api/auth/login (Secure Server-Side Authentication)
    if (endpoint === '/api/auth/login' && method === 'POST') {
      try {
        const resp = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        });
        const data = await resp.json();
        if (!resp.ok || !data.success) {
          throw { message: data.message || 'Invalid credentials. Please check your username and password.' };
        }
        if (!data.token) throw new Error('Missing authentication token.');
        localStorage.setItem('auth_token', data.token);
        setSessionUser(data.user);
        return data;
      } catch (err) {
        const isNetworkErr = (!navigator.onLine) || (err && (
          (err.name === 'TypeError' && err.message && err.message.toLowerCase().includes('fetch')) ||
          (typeof err.message === 'string' && (
            err.message.toLowerCase().includes('failed to fetch') ||
            err.message.toLowerCase().includes('networkerror') ||
            err.message.toLowerCase().includes('load failed') ||
            err.message.toLowerCase().includes('network error')
          ))
        ));
        if (isNetworkErr) {
          throw { message: 'Network error: Please check your internet connection and try again.' };
        }
        throw (err && err.message) ? err : { message: (err && (err.message || err.error)) || 'Login failed. Please check your credentials.' };
      }
    }

    // 2b. POST /api/auth/register-student
    if (endpoint === '/api/auth/register-student' && method === 'POST') {
      const { name, roll_no, prn_no, division_id, batch_id, email, password } = body;
      if (!name || !roll_no || !prn_no || !email || !password) {
        throw { message: 'Please fill all required registration fields.' };
      }

      const normEmail = email.trim().toLowerCase();
      const normPrn = prn_no.trim().toUpperCase();
      const divId = parseInt(division_id) || 1;
      const bId = parseInt(batch_id) || 1;
      const divName = divId === 2 ? 'SE(ECE)-B' : 'SE(ECE)-A';
      const batchName = (db.batches || []).find(b => b.id === bId)?.name || (divId === 2 ? 'B1' : 'A1');

      const targetStudent = {
        name:name.trim(), roll_no:String(roll_no).trim(), prn_no:normPrn,
        email:normEmail, division_id:divId, batch_id:bId, division_name:divName,
        batch_name:batchName, department_id:1, semester_id:1, status:'PENDING_APPROVAL',
        is_activated:false, registered_at:new Date().toISOString()
      };
      await saveRecord('pending_students', safeEmailKey(normEmail), 'PUT', {...targetStudent,password});
      const targetUser = { ...targetStudent, role:'STUDENT', username:normPrn };
      db.students.push(targetStudent);
      db.users.push(targetUser);
      saveLocalDB(db);
      setSessionUser(targetUser);

      return {
        success: true,
        user: targetUser,
        student: targetStudent,
        redirect: '#/pending-approval',
        message: `Welcome ${name}! Your registration has been submitted and is awaiting HOD approval.`
      };
    }

    // 3. POST /api/auth/logout
    if (endpoint === '/api/auth/logout' && method === 'POST') {
      setSessionUser(null);
      return { message: 'Logged out successfully' };
    }

    // 3b. Student Password Reset Request Endpoints
    if (endpoint === '/api/auth/request-password-reset' && method === 'POST') {
      return erpWrite(endpoint,'POST',body);
    }
    if (endpoint === '/api/hod/password-requests' && method === 'GET') {
      const data = await (await erpFetch(endpoint)).json();
      db.password_requests = data.requests || [];
      return data;
    }
    if (/^\/api\/hod\/password-requests\/[^/]+\/(approve|reject)$/.test(endpoint) && method === 'POST') {
      return erpWrite(endpoint,'POST',{reason:body.reason});
    }

    // 4. POST /api/student/setup-profile
    if (endpoint === '/api/student/setup-profile' && method === 'POST') {
      if (!currentUser || currentUser.role !== 'STUDENT') throw { message: 'Unauthorized access' };
      const { email: newEmail, prn_no: newPrn, new_password } = body;
      const cleanEmail = (newEmail || '').trim().toLowerCase();
      const cleanPrn = (newPrn || '').trim().toUpperCase();
      const cleanPass = (new_password || '').trim();

      const student = findCurrentStudent(db,currentUser);
      if (!student) throw new Error('Student not found.');
      await saveRecord('activated_students',student.id,'PATCH',{
        email:cleanEmail, new_password:cleanPass, current_password:body.current_password
      });
      currentUser.email = cleanEmail;
      currentUser.must_change_credentials = false;
      setSessionUser(currentUser);
      return { message: 'Profile activated successfully!', user: currentUser };
    }

    // 5. GET /api/student/dashboard
    if (endpoint === '/api/student/dashboard' && method === 'GET') {
      if (!currentUser || currentUser.role !== 'STUDENT') throw { message: 'Unauthorized access' };
      const student = findCurrentStudent(db, currentUser);
      const studentPrn = (student && student.prn_no) || (currentUser && currentUser.prn_no) || '';
      const studentId = student ? student.id : currentUser.id;
      const studentEmail = (student && student.email) || (currentUser && currentUser.email) || '';
      const studentName = (student && student.name) || (currentUser && currentUser.name) || '';

      const certs = (db.certificates || []).filter(c => {
        if (!c) return false;
        if (studentPrn && c.prn_no && c.prn_no.toUpperCase().trim() === studentPrn.toUpperCase().trim()) return true;
        if (studentId && (c.student_id == studentId || c.user_id == studentId)) return true;
        if (studentEmail && c.student_email && c.student_email.toLowerCase().trim() === studentEmail.toLowerCase().trim()) return true;
        if (studentName && c.student_name && c.student_name.trim().toLowerCase() === studentName.trim().toLowerCase()) return true;
        return false;
      });

      const approvedCerts = certs.filter(c => c.status === 'APPROVED');
      const pendingCerts = certs.filter(c => c.status === 'PENDING' || c.status === 'PENDING_APPROVAL');
      const rejectedCerts = certs.filter(c => c.status === 'REJECTED');

      let ss_th = 0, dsa_th = 0, sdc_th = 0, fds_th = 0, pme_th = 0, oec_th = 0, vec_th = 0;
      let sdc_lab = 0, dsa_lab = 0, vsec_lab = 0;

      approvedCerts.forEach(c => {
        if (c.subject_credits) {
          ss_th += c.subject_credits.SS_TH || 0;
          dsa_th += c.subject_credits.DSA_TH || 0;
          sdc_th += c.subject_credits.SDC_TH || 0;
          fds_th += c.subject_credits.FDS_TH || 0;
          pme_th += c.subject_credits.PME_TH || 0;
          oec_th += c.subject_credits.OEC_TH || 0;
          vec_th += c.subject_credits.VEC_TH || 0;

          sdc_lab += c.subject_credits.SDC_LAB || 0;
          dsa_lab += c.subject_credits.DSA_LAB || 0;
          vsec_lab += c.subject_credits.VSEC_LAB || 0;
        } else {
          const creds = parseInt(c.credited_lectures_count) || 5;
          const th = Math.ceil(creds * 0.6);
          const lab = creds - th;
          ss_th += Math.ceil(th * 0.4);
          dsa_th += Math.floor(th * 0.6);
          sdc_lab += Math.ceil(lab * 0.5);
          dsa_lab += Math.floor(lab * 0.5);
        }
      });

      const totalApprovedLectures = ss_th + dsa_th + sdc_th + fds_th + pme_th + oec_th + vec_th + sdc_lab + dsa_lab + vsec_lab;

      return {
        student: student || currentUser,
        stats: {
          total_certificates: certs.length,
          approved_certificates: approvedCerts.length,
          pending_certificates: pendingCerts.length,
          rejected_certificates: rejectedCerts.length,
          total_credited_lectures: totalApprovedLectures
        },
        total_credited_lectures: totalApprovedLectures,
        approved_certificates: approvedCerts.length,
        pending_certificates: pendingCerts.length,
        rejected_certificates: rejectedCerts.length,
        subject_breakdown: [
          { subject_name: "Signals & Systems (Theory)", subject_code: "SS-301", activity_type: "THEORY", teacher_name: "Dr. Sagar Shinde", lecture_count: ss_th },
          { subject_name: "Data Structures & Algorithms (Theory)", subject_code: "DSA-302", activity_type: "THEORY", teacher_name: "Dr. Dhanashree Kulkarni", lecture_count: dsa_th },
          { subject_name: "Semiconductor Devices & Circuits (Theory)", subject_code: "SDC-303", activity_type: "THEORY", teacher_name: "Dr. Priyanka Patil", lecture_count: sdc_th },
          { subject_name: "Fundamental of Data Science (Theory)", subject_code: "FDS-304", activity_type: "THEORY", teacher_name: "Ms. Dhanashree Dixit", lecture_count: fds_th },
          { subject_name: "Principles of Management (Theory)", subject_code: "PME-305", activity_type: "THEORY", teacher_name: "Ms. Muktai Surnar", lecture_count: pme_th },
          { subject_name: "Open Elective Course (Theory)", subject_code: "OEC-306", activity_type: "THEORY", teacher_name: "Mr. Vikas T.", lecture_count: oec_th },
          { subject_name: "Value Added Course (Theory)", subject_code: "VEC-307", activity_type: "THEORY", teacher_name: "Visiting Faculty", lecture_count: vec_th },
          { subject_name: "Semiconductor Devices Lab (Practical)", subject_code: "SDC-LAB-108", activity_type: "PRACTICAL", teacher_name: "Ms. Muktai Surnar", lecture_count: sdc_lab },
          { subject_name: "Data Structures Lab (Practical)", subject_code: "DSA-LAB-112", activity_type: "PRACTICAL", teacher_name: "Dr. Dhanashree Kulkarni", lecture_count: dsa_lab },
          { subject_name: "Vocational & Skill Lab (Practical)", subject_code: "VSEC-LAB-104", activity_type: "PRACTICAL", teacher_name: "Ms. Sujata Gaikwad", lecture_count: vsec_lab }
        ],
        recent_activities: approvedCerts.map(c => ({
          certificate_title: c.title,
          category: c.category,
          event_name: c.event_name,
          activity_date: c.certificate_date,
          day_of_week: 'Monday',
          approved_by: c.approved_by || c.verified_by || 'Dr. Dhanashree Kulkarni (HOD)',
          approved_at: c.approved_at ? new Date(c.approved_at).toLocaleDateString() : (c.certificate_date || 'Verified'),
          lecture_count: c.credited_lectures_count || 5,
          slot_details: []
        })),
        slot_details: [],
        certificates: certs
      };
    }

    // 6. Student Certificates API
    if (endpoint === '/api/student/certificates' && method === 'GET') {
      if (!currentUser) throw { message: 'Unauthorized access' };
      const student = findCurrentStudent(db, currentUser);
      const studentPrn = (student && student.prn_no) || (currentUser && currentUser.prn_no) || '';
      const studentId = student ? student.id : currentUser.id;
      const studentEmail = (student && student.email) || (currentUser && currentUser.email) || '';
      const studentName = (student && student.name) || (currentUser && currentUser.name) || '';

      const certs = (db.certificates || []).filter(c => {
        if (!c) return false;
        if (studentPrn && c.prn_no && c.prn_no.toUpperCase().trim() === studentPrn.toUpperCase().trim()) return true;
        if (studentId && (c.student_id == studentId || c.user_id == studentId)) return true;
        if (studentEmail && c.student_email && c.student_email.toLowerCase().trim() === studentEmail.toLowerCase().trim()) return true;
        if (studentName && c.student_name && c.student_name.trim().toLowerCase() === studentName.trim().toLowerCase()) return true;
        return false;
      });
      return { certificates: certs, success: true };
    }

    if (endpoint === '/api/student/certificates' && method === 'POST') {
      if (!currentUser || currentUser.role !== 'STUDENT') throw { message: 'Unauthorized access' };

      // Enforce strict 1 MB file upload limit
      const MAX_UPLOAD_BYTES = 1024 * 1024; // 1 MB
      if (body.file_size && body.file_size > MAX_UPLOAD_BYTES) {
        const sizeMb = (body.file_size / (1024 * 1024)).toFixed(2);
        throw { message: `File size exceeds 1 MB limit (${sizeMb} MB). Maximum allowed upload size is 1 MB.` };
      }
      if (body.file_url && body.file_url.startsWith('data:') && body.file_url.length > 1400000) {
        throw { message: 'Certificate file data exceeds 1 MB limit. Please upload a smaller document.' };
      }

      const student = findCurrentStudent(db, currentUser);
      const studentPrn = (student && student.prn_no) || (currentUser && currentUser.prn_no) || '';
      const studentId = student ? student.id : (currentUser.id || 1);
      const studentName = (student && student.name) || (currentUser && currentUser.name) || 'Student';
      const studentRoll = (student && student.roll_no) || (currentUser && currentUser.roll_no) || '01';
      const studentDiv = (student && student.division_name) || (currentUser && currentUser.division_name) || 'SE(ECE)-A';
      const studentBatch = (student && student.batch_name) || (currentUser && currentUser.batch_name) || 'A1';

      const newCert = {
        id: Date.now(),
        student_id: studentId,
        student_name: studentName,
        roll_no: studentRoll,
        prn_no: studentPrn,
        division_id: student ? student.division_id : 1,
        batch_id: student ? student.batch_id : 1,
        division_name: studentDiv,
        batch_name: studentBatch,
        student_email: (student && student.email) || (currentUser && currentUser.email) || '',
        title: body.title || 'Activity Certificate',
        event_name: body.event_name || 'Department Event',
        category: body.category || 'Hackathon',
        certificate_date: body.certificate_date || new Date().toISOString().split('T')[0],
        file_url: body.file_url || '',
        file_name: body.file_name || 'certificate.pdf',
        file_size: parseInt(body.file_size) || 0,
        description: body.description || '',
        num_days: parseInt(body.num_days) || 1,
        status: 'PENDING',
        created_at: new Date().toLocaleString()
      };

      await saveRecord('certificates',newCert.id,'PUT',newCert);
      db.certificates = db.certificates || [];
      db.certificates.unshift(newCert);
      saveLocalDB(db);


      return { message: 'Certificate submitted successfully!', certificate: newCert, success: true };
    }

    // 6b. Student Edit / Update Certificate Details (Modify reason, description, event info, or file)
    if ((endpoint.startsWith('/api/student/certificates/') && (endpoint.endsWith('/update') || method === 'PUT' || method === 'POST')) || (endpoint === '/api/student/certificates/update' && method === 'POST')) {
      if (!currentUser) throw { message: 'Unauthorized access' };

      // Enforce strict 1 MB file upload limit on replacement files
      const MAX_UPLOAD_BYTES = 1024 * 1024; // 1 MB
      if (body.file_size && body.file_size > MAX_UPLOAD_BYTES) {
        const sizeMb = (body.file_size / (1024 * 1024)).toFixed(2);
        throw { message: `Replacement file size exceeds 1 MB limit (${sizeMb} MB). Maximum allowed upload size is 1 MB.` };
      }
      if (body.file_url && body.file_url.startsWith('data:') && body.file_url.length > 1400000) {
        throw { message: 'Replacement certificate file data exceeds 1 MB limit. Please upload a smaller document.' };
      }

      const parts = endpoint.split('/');
      let certId = body && body.id;
      if (!certId) {
        const certIdx = parts.indexOf('certificates');
        if (certIdx !== -1 && parts[certIdx + 1] && parts[certIdx + 1] !== 'update') {
          certId = parts[certIdx + 1];
        }
      }
      const cert = (db.certificates || []).find(c => String(c.id) === String(certId));
      if (!cert) throw { message: 'Certificate not found' };

      const student = findCurrentStudent(db, currentUser);
      const studentPrn = (student && student.prn_no) || (currentUser && currentUser.prn_no) || '';
      const studentId = student ? student.id : currentUser.id;

      if (currentUser.role === 'STUDENT' && String(cert.student_id) !== String(studentId) && cert.prn_no !== studentPrn) {
        throw { message: 'Unauthorized: You can only edit your own certificate submissions.' };
      }

      if (body && body.title !== undefined && String(body.title).trim()) cert.title = String(body.title).trim();
      if (body && body.event_name !== undefined && String(body.event_name).trim()) cert.event_name = String(body.event_name).trim();
      if (body && body.category !== undefined && String(body.category).trim()) cert.category = String(body.category).trim();
      if (body && body.certificate_date !== undefined && String(body.certificate_date).trim()) cert.certificate_date = String(body.certificate_date).trim();
      if (body && body.description !== undefined) cert.description = String(body.description).trim();
      if (body && body.num_days !== undefined) cert.num_days = parseInt(body.num_days) || 1;
      if (body && body.file_url) cert.file_url = body.file_url;
      if (body && body.file_name) cert.file_name = body.file_name;
      if (body && body.file_size !== undefined) cert.file_size = parseInt(body.file_size) || 0;
      cert.updated_at = new Date().toLocaleString();

      // If certificate was previously rejected, re-submitting with updated reason sets it back to PENDING for review
      if (cert.status === 'REJECTED' || (body && body.resubmit)) {
        cert.status = 'PENDING';
        delete cert.rejection_reason;
        delete cert.rejected_by;
      }

      const updates = {...cert};
      if (!body.file_url) delete updates.file_url;
      await saveRecord('certificates',cert.id,'PATCH',updates);
      saveLocalDB(db);

      return { success: true, message: 'Certificate details and reason updated successfully!', certificate: cert };
    }

    // 7. Teacher / HOD Certificates API
    if ((endpoint === '/api/teacher/certificates' || endpoint === '/api/teacher/certificates/pending') && method === 'GET') {
      if (!currentUser || (currentUser.role !== 'HOD' && currentUser.role !== 'TEACHER')) {
        throw { message: 'Unauthorized access' };
      }
      return { certificates: db.certificates || [], success: true };
    }

    // 8. HOD Approve Certificate — Increment Exact Selected Subject Attendance
    if (endpoint.includes('/certificates/') && endpoint.endsWith('/approve') && method === 'POST') {
      const parts = endpoint.split('/');
      const certId = parts.includes('certificates') ? parts[parts.indexOf('certificates') + 1] : parts[4];
      const cert = (db.certificates || []).find(c => String(c.id) === String(certId));
      if (!cert) throw { message: 'Certificate not found' };

      const subject_credits = {
        SS_TH: 0,
        DSA_TH: 0,
        SDC_TH: 0,
        FDS_TH: 0,
        PME_TH: 0,
        OEC_TH: 0,
        VEC_TH: 0,
        SDC_LAB: 0,
        DSA_LAB: 0,
        VSEC_LAB: 0
      };

      let total_credits = 0;

      if (body.selected_days && Array.isArray(body.selected_days)) {
        body.selected_days.forEach(day => {
          const entryIds = day.entry_ids || [];
          entryIds.forEach(id => {
            const entry = (db.timetable || []).find(t => String(t.id) === String(id));
            if (entry) {
              const cat = resolveSubjectCategory(entry.subject_name, entry.subject_code, entry.activity_type);
              subject_credits[cat] = (subject_credits[cat] || 0) + 1;
              total_credits++;
            }
          });
        });
      }

      if (total_credits === 0) {
        const reqCredits = parseInt(body.credited_lectures_count) || 5;
        subject_credits.SS_TH = Math.ceil(reqCredits * 0.4);
        subject_credits.DSA_TH = Math.floor(reqCredits * 0.4);
        subject_credits.SDC_LAB = reqCredits - subject_credits.SS_TH - subject_credits.DSA_TH;
        total_credits = reqCredits;
      }

      const approverName = (currentUser && currentUser.name) ? currentUser.name : (
        (typeof App !== 'undefined' && App.currentUser && App.currentUser.name) ? App.currentUser.name : (
          (typeof App !== 'undefined' && App.currentProfile && App.currentProfile.name) ? App.currentProfile.name : 'Dr. Dhanashree Kulkarni (HOD)'
        )
      );

      cert.status = 'APPROVED';
      cert.approved_at = new Date().toISOString();
      cert.approved_by = approverName;
      cert.verified_by = approverName;
      cert.credited_lectures_count = total_credits;
      cert.subject_credits = subject_credits;
      cert.approved_num_days = (body.selected_days && body.selected_days.length) || body.num_days || cert.num_days || 1;
      if (!cert.num_days) cert.num_days = cert.approved_num_days;

        const patchData = {
          status: cert.status,
          approved_at: cert.approved_at,
          approved_by: cert.approved_by,
          verified_by: cert.verified_by,
          credited_lectures_count: cert.credited_lectures_count,
          subject_credits: cert.subject_credits,
          approved_num_days: cert.approved_num_days,
          num_days: cert.num_days
        };
      await saveRecord('certificates',cert.id,'PATCH',patchData);
      saveLocalDB(db);

      return { success: true, message: '🎉 Certificate approved & exact subject attendance credited!', certificate: cert };
    }

    // 9. HOD Reject Certificate
    if (endpoint.includes('/certificates/') && endpoint.endsWith('/reject') && method === 'POST') {
      const parts = endpoint.split('/');
      const certId = parts.includes('certificates') ? parts[parts.indexOf('certificates') + 1] : parts[4];
      const cert = (db.certificates || []).find(c => String(c.id) === String(certId));
      if (!cert) throw { message: 'Certificate not found' };

      const reviewerName = (currentUser && currentUser.name) ? currentUser.name : (
        (typeof App !== 'undefined' && App.currentUser && App.currentUser.name) ? App.currentUser.name : (
          (typeof App !== 'undefined' && App.currentProfile && App.currentProfile.name) ? App.currentProfile.name : 'Dr. Dhanashree Kulkarni (HOD)'
        )
      );

      cert.status = 'REJECTED';
      cert.rejection_reason = body.reason || 'Rejected by Faculty/HOD';
      cert.rejected_by = reviewerName;
      cert.verified_by = reviewerName;
      cert.approved_by = reviewerName;
      cert.rejected_at = new Date().toISOString();
        const patchData = {
          status: cert.status,
          rejection_reason: cert.rejection_reason,
          rejected_by: cert.rejected_by,
          verified_by: cert.verified_by,
          approved_by: cert.approved_by,
          rejected_at: cert.rejected_at
        };
      await saveRecord('certificates',cert.id,'PATCH',patchData);
      saveLocalDB(db);

      return { success: true, message: 'Certificate rejected', certificate: cert };
    }

    // 9.5. Delete Faculty Endpoint
    if (endpoint.startsWith('/api/hod/teachers/') && method === 'DELETE') {
      const teacherId = endpoint.split('/').pop();
      const teacher = (db.teachers || []).find(t => String(t.id) === String(teacherId) || (t.teacher_id_code && t.teacher_id_code.toUpperCase() === String(teacherId).toUpperCase()));
      const codeOrId = teacher ? (teacher.teacher_id_code || String(teacher.id)) : String(teacherId);

      await saveRecord('teachers',codeOrId,'DELETE');
      db.deleted_teacher_ids = db.deleted_teacher_ids || [];
      if (!db.deleted_teacher_ids.includes(codeOrId)) db.deleted_teacher_ids.push(codeOrId);
      if (teacher && teacher.id && !db.deleted_teacher_ids.includes(String(teacher.id))) db.deleted_teacher_ids.push(String(teacher.id));
      if (teacher && teacher.teacher_id_code && !db.deleted_teacher_ids.includes(teacher.teacher_id_code)) db.deleted_teacher_ids.push(teacher.teacher_id_code);

      db.teachers = (db.teachers || []).filter(t => String(t.id) !== String(teacherId) && t.teacher_id_code !== teacherId && (teacher ? t.teacher_id_code !== teacher.teacher_id_code : true));

      if (teacher && teacher.user_id) {
        db.users = (db.users || []).filter(u => String(u.id) !== String(teacher.user_id));
      } else if (teacher && teacher.email) {
        db.users = (db.users || []).filter(u => u.email && u.email.toLowerCase() !== teacher.email.toLowerCase());
      }

      saveLocalDB(db);


      return { success: true, message: 'Faculty member ' + (teacher ? teacher.name : '') + ' deleted successfully' };
    }

    // 10. Delete Certificate Endpoint
    if (endpoint.includes('/certificates') && (endpoint.includes('/delete') || method === 'DELETE')) {
      const parts = endpoint.split('/');
      const certId = parts.includes('certificates') ? parts[parts.indexOf('certificates') + 1] : parts.pop();
      if (certId) {
        const cidStr = String(certId);
        await saveRecord('certificates',cidStr,'DELETE');
        db.deleted_cert_ids = db.deleted_cert_ids || [];
        if (!db.deleted_cert_ids.includes(cidStr)) {
          db.deleted_cert_ids.push(cidStr);
        }
        db.certificates = (db.certificates || []).filter(c => String(c.id) !== cidStr);
        saveLocalDB(db);


        return { success: true, message: 'Certificate permanently deleted' };
      }
    }

    // 11. HOD / Teacher Dashboard
    if (endpoint === '/api/teacher/dashboard' && method === 'GET') {
      const certs = db.certificates || [];
      const stList = db.students || [];
      const teacher = (db.teachers || []).find(t => currentUser && (t.user_id == currentUser.id || t.email == currentUser.email)) || (db.teachers || [])[0] || { name: 'Dr. Dhanashree Kulkarni', teacher_id_code: 'HOD101', designation: 'Head of Department' };
      const pendingCerts = certs.filter(c => c.status === 'PENDING' || c.status === 'PENDING_APPROVAL');
      const approvedCerts = certs.filter(c => c.status === 'APPROVED');
      const rejectedCerts = certs.filter(c => c.status === 'REJECTED');
      const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
      const todayName = days[new Date().getDay()];

      return {
        teacher: teacher,
        pending_certificates: pendingCerts.length,
        approved_certificates: approvedCerts.length,
        rejected_certificates: rejectedCerts.length,
        total_students: stList.length,
        today_name: todayName,
        today_classes: (db.timetable || []).filter(t => t.day_of_week === todayName).slice(0, 5),
        stats: {
          total_students: stList.length,
          pending_certificates: pendingCerts.length,
          approved_certificates: approvedCerts.length,
          rejected_certificates: rejectedCerts.length,
          total_certificates: certs.length
        },
        recent_certificates: certs.slice(0, 10),
        pending_queue: pendingCerts
      };
    }

    // 12. Faculty Management Endpoints
    if (endpoint === '/api/hod/teachers' && method === 'GET') {
      (db.teachers || []).forEach(t => {
        const u = (db.users || []).find(user => user.id == t.user_id || (user.role === 'HOD' && t.teacher_id_code === 'HOD101') || (user.role === 'TEACHER' && t.teacher_id_code === 'T102'));
        if (u && u.email) {
          t.email = u.email;
        }
      });
      return { teachers: db.teachers || [] };
    }

    if (endpoint === '/api/hod/teachers' && method === 'POST') {
      const autoCode = body.teacher_id_code || ('T' + Math.floor(100 + Math.random() * 900));
      const newTeacher = {
        id: body.id || Date.now(),
        user_id: body.user_id || (1000 + Date.now() % 10000),
        name: body.name,
        teacher_id_code: autoCode,
        designation: body.designation || 'Faculty',
        email: body.email,
        department_id: 1
      };
      await saveRecord('teachers',autoCode,'PUT',{...newTeacher,password:body.password});
      db.teachers = db.teachers || [];
      db.teachers = db.teachers.filter(t => t.teacher_id_code !== autoCode && String(t.id) !== String(newTeacher.id));
      db.teachers.push(newTeacher);

      // Create or update matching user in db.users for login access
      db.users = db.users || [];
      const newUser = {
        id: newTeacher.user_id,
        email: newTeacher.email,
        username: autoCode,
        name: newTeacher.name,
        role: (newTeacher.designation && newTeacher.designation.includes('Head')) ? 'HOD' : 'TEACHER',
        status: 'APPROVED',
        is_activated: true,
        must_change_credentials: false
      };
      db.users = db.users.filter(u => u.id !== newUser.id && u.email !== newUser.email && (u.username ? u.username.toUpperCase() !== autoCode.toUpperCase() : true));
      db.users.push(newUser);

      // Remove from deleted_teacher_ids if previously deleted
      db.deleted_teacher_ids = (db.deleted_teacher_ids || []).filter(x => x !== autoCode && x !== String(newTeacher.id));

      saveLocalDB(db);


      return { success: true, message: 'Faculty member added successfully', teacher: newTeacher };
    }

    // 13. HOD Students Management Endpoints
    if (endpoint === '/api/hod/students' && method === 'GET') {
      return { students: db.students || [], users: db.users || [] };
    }

    if (endpoint === '/api/hod/students' && method === 'POST') {
      const { name, roll_no, prn_no, division_id, batch_id, email, password } = body;
      const normEmail = (email || '').trim().toLowerCase();
      const normPrn = (prn_no || '').trim().toUpperCase();
      const divId = parseInt(division_id) || 1;
      const bId = parseInt(batch_id) || 1;
      const divName = divId === 2 ? 'SE(ECE)-B' : 'SE(ECE)-A';
      const batchName = (db.batches || []).find(b => b.id === bId)?.name || (divId === 2 ? 'B1' : 'A1');

      const st = {name:name.trim(), roll_no:String(roll_no).trim(), prn_no:normPrn,
        division_id:divId,batch_id:bId,division_name:divName,batch_name:batchName,
        email:normEmail,department_id:1,semester_id:1};
      const enrolled = await saveRecord('hod_students',normPrn,'PUT',{...st,password});
      Object.assign(st,enrolled);
      await fetchCloudDB(true);

      return { success: true, message: `Student ${name} enrolled successfully.`, student: st };
    }

    if (endpoint.startsWith('/api/hod/students/') && endpoint.includes('/approve') && method === 'POST') {
      const studentId = endpoint.split('/')[4];
      const normEmail = (body.email || '').trim().toLowerCase();
      const normPrn = (body.prn_no || '').trim().toUpperCase();

      // Find student in db.students by id, u_ prefixed id, user_id, email, or PRN
      const matchedStudents = (db.students || []).filter(s => 
        (studentId && String(s.id) === String(studentId)) ||
        (studentId && String(s.user_id) === String(studentId)) ||
        (studentId && studentId.startsWith('u_') && String(s.user_id) === studentId.slice(2)) ||
        (normEmail && s.email && s.email.trim().toLowerCase() === normEmail) ||
        (normPrn && s.prn_no && s.prn_no.trim().toUpperCase() === normPrn)
      );

      const email = normEmail || matchedStudents[0]?.email;
      if (!email) throw new Error('Registration email missing.');
      await saveRecord('student_approvals',safeEmailKey(email),'PUT',{
        status:'APPROVED',approved_at:new Date().toISOString()
      });
      await fetchCloudDB(true);

      return { success: true, message: 'Student registration approved successfully' };
    }

    if (endpoint.startsWith('/api/hod/students/') && method === 'DELETE') {
      const studentId = endpoint.split('/').pop();
      const st = (db.students || []).find(s => String(s.id) === String(studentId) || (s.prn_no && String(s.prn_no) === String(studentId)));
      if (!st) throw new Error('Student not found.');
      if (String(st.status).startsWith('PENDING')) {
        await saveRecord('pending_students', safeEmailKey(st.email), 'DELETE');
      } else {
        await saveRecord('activated_students',st.id,'DELETE');
      }
      await fetchCloudDB(true);

      return { success: true, message: 'Student removed successfully and session revoked' };
    }

    if (endpoint.startsWith('/api/hod/students/') && endpoint.includes('/reset-password') && method === 'POST') {
      const studentId = endpoint.split('/')[4];
      const { new_password } = body;
      const st = (db.students || []).find(s => String(s.id) === String(studentId));
      if (st) {
        await saveRecord('activated_students',st.id,'PATCH',{new_password});

        return { success: true, message: 'Password reset successfully' };
      }
      throw { message: 'Student not found' };
    }

    // 13.5. Teacher / HOD Student Search & Profile Details API
    if (endpoint.startsWith('/api/teacher/students') && method === 'GET') {
      const urlObj = new URL('http://dummy' + endpoint);
      const pathParts = urlObj.pathname.split('/').filter(Boolean);

      // Detail route: /api/teacher/students/:id
      if (pathParts.length >= 4) {
        const studentId = pathParts[3];
        const student = (db.students || []).find(s => 
          String(s.id) === String(studentId) || 
          String(s.user_id) === String(studentId) ||
          (s.prn_no && String(s.prn_no).toUpperCase() === String(studentId).toUpperCase())
        );

        if (!student) {
          throw { message: 'Student not found' };
        }

        const div = (db.divisions || []).find(d => String(d.id) === String(student.division_id));
        const divisionName = student.division_name || (div ? div.name : (student.division_id == 2 ? 'SE(ECE)-B' : 'SE(ECE)-A'));
        const batch = (db.batches || []).find(b => String(b.id) === String(student.batch_id));
        const batchName = student.batch_name || (batch ? batch.name : (student.division_id == 2 ? 'B1' : 'A1'));

        const enrichedStudent = {
          ...student,
          division_name: divisionName,
          batch_name: batchName,
          department_name: 'Electronics & Computer Engineering'
        };

        const certs = (db.certificates || []).filter(c => 
          String(c.student_id) === String(student.id) || 
          (student.user_id && String(c.student_id) === String(student.user_id)) ||
          (student.prn_no && c.prn_no && c.prn_no.toUpperCase() === student.prn_no.toUpperCase())
        );

        const activities = certs.map(c => ({
          id: c.id,
          activity_date: c.certificate_date || c.created_at || '',
          certificate_title: c.title || c.event_name || 'Activity Certificate',
          event_name: c.event_name || c.title || 'Event',
          status: c.status,
          credited_lectures_count: c.credited_lectures_count || 0,
          subject_credits: c.subject_credits || {}
        }));

        const subjectMap = {
          SS_TH: { name: 'Signals and Systems (Theory)', code: 'SS', count: 0 },
          DSA_TH: { name: 'Data Structures and Algorithms (Theory)', code: 'DSA', count: 0 },
          SDC_TH: { name: 'Semiconductor Devices and Circuits (Theory)', code: 'SDC', count: 0 },
          FDS_TH: { name: 'Fundamental of Data Science (Theory)', code: 'FDS', count: 0 },
          PME_TH: { name: 'Principles of Management and Entrepreneurship (Theory)', code: 'PME', count: 0 },
          OEC_TH: { name: 'Open Elective Course (Theory)', code: 'OEC', count: 0 },
          VEC_TH: { name: 'Value Education Course (Theory)', code: 'VEC', count: 0 },
          SDC_LAB: { name: 'SDC Lab (Practical)', code: 'SDC-P', count: 0 },
          DSA_LAB: { name: 'DSA Lab (Practical)', code: 'DSA-P', count: 0 },
          VSEC_LAB: { name: 'VSEC Lab (Practical)', code: 'VSEC-P', count: 0 }
        };

        certs.filter(c => c.status === 'APPROVED').forEach(c => {
          if (c.subject_credits) {
            Object.keys(subjectMap).forEach(k => {
              subjectMap[k].count += (c.subject_credits[k] || 0);
            });
          } else {
            const creds = parseInt(c.credited_lectures_count) || 5;
            const th = Math.ceil(creds * 0.6);
            const lab = creds - th;
            subjectMap.SS_TH.count += Math.ceil(th * 0.4);
            subjectMap.DSA_TH.count += Math.floor(th * 0.6);
            subjectMap.SDC_LAB.count += Math.ceil(lab * 0.5);
            subjectMap.DSA_LAB.count += Math.floor(lab * 0.5);
          }
        });

        const activeSummary = Object.values(subjectMap)
          .filter(s => s.count > 0)
          .map(s => ({
            subject_name: s.name,
            subject_code: s.code,
            total_count: s.count
          }));

        return {
          student: enrichedStudent,
          certificates: certs,
          activities: activities,
          summary: activeSummary.length > 0 ? activeSummary : Object.values(subjectMap).map(s => ({ subject_name: s.name, subject_code: s.code, total_count: 0 }))
        };
      }

      // Search route: /api/teacher/students?q=...&division_id=...
      const q = (urlObj.searchParams.get('q') || '').trim().toLowerCase();
      const divId = (urlObj.searchParams.get('division_id') || '').trim();
      const batchId = (urlObj.searchParams.get('batch_id') || '').trim();

      const deletedIds = new Set((db.deleted_student_ids || []).map(x => String(x).toUpperCase()));

      let results = (db.students || []).filter(s => {
        if (!s) return false;
        if (s.id && deletedIds.has(String(s.id).toUpperCase())) return false;
        if (s.prn_no && deletedIds.has(String(s.prn_no).toUpperCase())) return false;
        if (s.user_id && deletedIds.has(String(s.user_id).toUpperCase())) return false;

        if (divId && String(s.division_id) !== String(divId)) {
          return false;
        }
        if (batchId && String(s.batch_id) !== String(batchId)) {
          return false;
        }

        if (q) {
          const nameMatch = (s.name || '').toLowerCase().includes(q);
          const rollMatch = String(s.roll_no || '').toLowerCase().includes(q);
          const prnMatch = (s.prn_no || '').toLowerCase().includes(q);
          const emailMatch = (s.email || '').toLowerCase().includes(q);
          const userMatch = (s.username || '').toLowerCase().includes(q);
          if (!nameMatch && !rollMatch && !prnMatch && !emailMatch && !userMatch) {
            return false;
          }
        }

        return true;
      });

      results = results.map(s => {
        const div = (db.divisions || []).find(d => String(d.id) === String(s.division_id));
        const divisionName = s.division_name || (div ? div.name : (s.division_id == 2 ? 'SE(ECE)-B' : 'SE(ECE)-A'));
        const batch = (db.batches || []).find(b => String(b.id) === String(s.batch_id));
        const batchName = s.batch_name || (batch ? batch.name : (s.division_id == 2 ? 'B1' : 'A1'));

        return {
          ...s,
          division_name: divisionName,
          batch_name: batchName,
          department_name: 'Electronics & Computer Engineering'
        };
      });

      return { students: results };
    }

    // 14. HOD Security PIN & Password Endpoints
    if (endpoint === '/api/hod/verify-pin' && method === 'POST') {
      const pin = (body.pin || '').trim();
      const token = localStorage.getItem('auth_token') || sessionStorage.getItem('auth_token') || '';
      const resp = await fetch('/api/hod/verify-pin', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + token
        },
        body: JSON.stringify({ pin })
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.success) {
        throw { message: data.message || 'Incorrect HOD Security PIN' };
      }
      return data;
    }

    if (endpoint === '/api/hod/change-password' && method === 'POST') {
      const { new_email, new_password, new_pin } = body;
      const hodUser = currentUser;
      await saveRecord('teachers','HOD101','PATCH',{
        email:new_email || undefined,new_password,new_pin,current_password:body.current_password
      });
      if (new_email) hodUser.email = new_email;
      setSessionUser(hodUser);

      return { success: true, message: 'HOD credentials updated successfully', user: hodUser };
    }

    // 15. Timetable API (With Live Realtime Database Updates)
    if (endpoint.startsWith('/api/timetable')) {
      if (method === 'POST') {
        db.timetable = db.timetable || [];
        if (body.id) {
          const idx = db.timetable.findIndex(t => String(t.id) === String(body.id));
          if (idx !== -1) db.timetable[idx] = { ...db.timetable[idx], ...body };
          else db.timetable.push({ ...body, id: Date.now() });
        } else {
          db.timetable.push({ ...body, id: Date.now() });
        }
        await saveRecord('timetable',null,'PUT',db.timetable);
        saveLocalDB(db);
        return { success: true, message: 'Timetable entry saved & synced to all student portals!', timetable: db.timetable };
      }
      if (method === 'DELETE') {
        const parts = endpoint.split('/');
        const entryId = parts.pop();
        if (entryId) {
          db.timetable = (db.timetable || []).filter(t => String(t.id) !== String(entryId));
          await saveRecord('timetable',null,'PUT',db.timetable);
          saveLocalDB(db);
          return { success: true, message: 'Timetable entry deleted & synced' };
        }
      }
      return { timetable: db.timetable || [], success: true };
    }

    // 16. Meta API
    if (endpoint === '/api/meta') {
      return {
        departments: db.departments,
        semesters: db.semesters,
        divisions: db.divisions,
        batches: db.batches,
        time_slots: db.time_slots,
        timetable: db.timetable,
        teachers: db.teachers,
        subjects: [
          { id: 1, name: "Signals and Systems", code: "SS" },
          { id: 2, name: "Data Structures and Algorithms", code: "DSA" },
          { id: 3, name: "Semiconductor Devices and Circuits", code: "SDC" },
          { id: 4, name: "Fundamental of Data Science", code: "FDS" },
          { id: 5, name: "Principles of Management and Entrepreneurship", code: "PME" },
          { id: 6, name: "Vocational & Skill Enhancement Course", code: "VSEC" },
          { id: 7, name: "Open Elective Course", code: "OEC" },
          { id: 8, name: "Value Added Course", code: "VEC" }
        ]
      };
    }

    // 18. Assignments API (Full Lifecycle: HOD, Faculty & Student Submissions)
    // GET /api/assignments
    if (endpoint === '/api/assignments' && method === 'GET') {
      const allAsgns = (db.assignments || []).slice().sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
      const allSubs = db.assignment_submissions || [];
      return { assignments: allAsgns, submissions: allSubs, success: true };
    }

    // POST /api/assignments (Create/Upload Assignment)
    if (endpoint === '/api/assignments' && method === 'POST') {
      const userRole = String((currentUser && currentUser.role) || '').toUpperCase();
      if (userRole !== 'HOD' && userRole !== 'TEACHER' && userRole !== 'FACULTY' && userRole !== 'ADMIN') {
        throw { message: 'Access Denied: Only Faculty and HOD can create & upload assignments.' };
      }
      const { title, subject, division, batch, issue_date, due_date, total_marks, instructions, file_url, file_name, file_size, storage_path } = body;
      if (!title || !title.trim()) throw { message: 'Assignment Title is required.' };
      if (!subject || !subject.trim()) throw { message: 'Subject is required.' };
      if (!issue_date) throw { message: 'Issue Date is required.' };
      if (!due_date) throw { message: 'Last Date of Submission is required.' };

      // Validate due_date is not earlier than issue_date
      const issD = new Date(issue_date);
      const dueD = new Date(due_date.includes('T') ? due_date : due_date + 'T23:59:59');
      if (dueD < issD) {
        throw { message: 'Last Date of Submission cannot be earlier than the Issue Date.' };
      }

      const asgnId = 'asgn_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);
      const newAsgn = {
        id: asgnId,
        title: title.trim(),
        subject: subject.trim(),
        division: division || 'ALL',
        batch: batch || 'ALL',
        issue_date: issue_date,
        due_date: due_date,
        total_marks: total_marks || '25',
        instructions: (instructions || '').trim(),
        file_url: file_url || '',
        file_name: file_name || '',
        file_size: file_size || '',
        storage_path: storage_path || '',
        created_by_id: currentUser.id || currentUser.user_id || 'FACULTY',
        created_by_name: currentUser.name || 'Faculty Member',
        created_by_role: currentUser.role || 'TEACHER',
        created_at: Date.now(),
        updated_at: Date.now()
      };

      const created = await erpWrite('/api/assignments','POST',newAsgn);
      Object.assign(newAsgn,created.assignment);
      db.assignments = db.assignments || [];
      db.assignments.unshift(newAsgn);
      if (typeof g_cloudDB !== 'undefined' && g_cloudDB) {
        g_cloudDB.assignments = db.assignments;
      }
      saveLocalDB(db);
      if (typeof saveDB === 'function') saveDB(db);

      try {
        if (typeof App !== 'undefined' && typeof App.onRealtimeUpdate === 'function') {
          App.onRealtimeUpdate('assignments');
        }
      } catch(e) {}

      return { success: true, assignment: newAsgn, message: 'Assignment uploaded & published successfully!' };
    }

    // DELETE /api/assignments/:id or POST /api/assignments/delete
    if ((endpoint.startsWith('/api/assignments/') && (method === 'DELETE' || endpoint.endsWith('/delete'))) || (endpoint === '/api/assignments/delete' && method === 'POST')) {
      if (!currentUser || (currentUser.role !== 'HOD' && currentUser.role !== 'TEACHER')) {
        throw { message: 'Access Denied: Only Faculty and HOD can manage assignments.' };
      }
      const parts = endpoint.split('/');
      let asgnId = body.id || body.assignment_id;
      if (!asgnId && parts.length >= 3) asgnId = parts[3];

      if (!asgnId) throw { message: 'Assignment ID is required.' };

      await erpWrite('/api/assignments/delete','POST',{id:asgnId});
      db.assignments = (db.assignments || []).filter(a => String(a.id) !== String(asgnId));
      db.assignment_submissions = (db.assignment_submissions || []).filter(s => String(s.assignment_id) !== String(asgnId));
      db.deleted_assignment_ids = db.deleted_assignment_ids || [];
      if (!db.deleted_assignment_ids.includes(String(asgnId))) {
        db.deleted_assignment_ids.push(String(asgnId));
      }
      saveLocalDB(db);
      if (typeof saveDB === 'function') saveDB(db);

      // 5. Broadcast update to all components immediately
      if (typeof App !== 'undefined' && typeof App.onRealtimeUpdate === 'function') {
        try { App.onRealtimeUpdate('assignments'); } catch(e) {}
      }

      return {
        success: true,
        message: 'Assignment permanently deleted from active database and cloud storage.',
        id: asgnId
      };
    }

    // POST /api/assignments/submit (Student Solution Submission)
    if (endpoint === '/api/assignments/submit' && method === 'POST') {
      if (!currentUser || currentUser.role !== 'STUDENT') {
        throw { message: 'Access Denied: Only registered students can submit assignment solutions.' };
      }
      const { assignment_id, remarks, file_url, file_name, file_size, storage_path } = body;
      if (!assignment_id) throw { message: 'Assignment ID is required.' };
      if (!file_url && (!remarks || !remarks.trim())) {
        throw { message: 'Please attach a solution document or provide notes/remarks.' };
      }

      const asgn = (db.assignments || []).find(a => String(a.id) === String(assignment_id));
      if (!asgn) throw { message: 'Assignment record not found.' };

      let dueDate = null;
      if (asgn.due_date) {
        dueDate = new Date(asgn.due_date.includes('T') ? asgn.due_date : asgn.due_date + 'T23:59:59');
      }
      const isPast = dueDate && (new Date() > dueDate);

      const studentPrn = (currentUser.prn_no || '').trim().toUpperCase();
      const subId = 'sub_' + assignment_id + '_' + (studentPrn || currentUser.student_id || currentUser.id || Date.now());

      const newSub = {
        id: subId,
        assignment_id: String(assignment_id),
        student_id: currentUser.student_id || currentUser.id,
        student_name: currentUser.name || 'Student',
        student_prn: studentPrn,
        student_roll: currentUser.roll_no || 'N/A',
        division_name: currentUser.division_name || 'SE(ECE)',
        batch_name: currentUser.batch_name || 'A1',
        submitted_at: new Date().toISOString(),
        is_late: isPast,
        remarks: (remarks || '').trim(),
        file_url: file_url || '',
        file_name: file_name || '',
        file_size: file_size || '',
        storage_path: storage_path || '',
        status: isPast ? 'SUBMITTED_LATE' : 'SUBMITTED'
      };

      const saved = await erpWrite('/api/assignments/submit','POST',newSub);
      Object.assign(newSub,saved.submission);
      db.assignment_submissions = db.assignment_submissions || [];
      const existingIdx = db.assignment_submissions.findIndex(s => String(s.assignment_id) === String(assignment_id) && ((studentPrn && s.student_prn === studentPrn) || (s.student_id == newSub.student_id)));
      if (existingIdx >= 0) {
        db.assignment_submissions[existingIdx] = newSub;
      } else {
        db.assignment_submissions.push(newSub);
      }
      saveLocalDB(db);
      if (typeof saveDB === 'function') saveDB(db);

      return { success: true, submission: newSub, message: '🎉 Assignment solution submitted successfully!' };
    }

        // 17. Reports API (Sums Exact Approved Subject Credits for Every Student)
    if (endpoint.startsWith('/api/reports')) {
      const allStudents = db.students || [];
      const allCerts = db.certificates || [];

      const cumulative_student_summary = allStudents.map(s => {
        const studentPrn = (s.prn_no || '').trim().toUpperCase();
        const studentId = s.id;

        const approvedCerts = allCerts.filter(c => {
          if (c.status !== 'APPROVED') return false;
          if (studentPrn && c.prn_no && c.prn_no.trim().toUpperCase() === studentPrn) return true;
          if (studentId && c.student_id == studentId) return true;
          return false;
        });

        let ss_th = 0, dsa_th = 0, sdc_th = 0, fds_th = 0, pme_th = 0, oec_th = 0, vec_th = 0;
        let sdc_lab = 0, dsa_lab = 0, vsec_lab = 0;

        approvedCerts.forEach(c => {
          if (c.subject_credits) {
            ss_th += c.subject_credits.SS_TH || 0;
            dsa_th += c.subject_credits.DSA_TH || 0;
            sdc_th += c.subject_credits.SDC_TH || 0;
            fds_th += c.subject_credits.FDS_TH || 0;
            pme_th += c.subject_credits.PME_TH || 0;
            oec_th += c.subject_credits.OEC_TH || 0;
            vec_th += c.subject_credits.VEC_TH || 0;

            sdc_lab += c.subject_credits.SDC_LAB || 0;
            dsa_lab += c.subject_credits.DSA_LAB || 0;
            vsec_lab += c.subject_credits.VSEC_LAB || 0;
          } else {
            const creds = parseInt(c.credited_lectures_count) || 5;
            const th = Math.ceil(creds * 0.6);
            const lab = creds - th;
            ss_th += Math.ceil(th * 0.4);
            dsa_th += Math.floor(th * 0.6);
            sdc_lab += Math.ceil(lab * 0.5);
            dsa_lab += Math.floor(lab * 0.5);
          }
        });

        const total_theory = ss_th + dsa_th + sdc_th + fds_th + pme_th + oec_th + vec_th;
        const total_lab = sdc_lab + dsa_lab + vsec_lab;
        const total_accumulated_activities = total_theory + total_lab;

        return {
          id: s.id,
          roll_no: s.roll_no,
          student_name: s.name,
          prn_no: s.prn_no,
          division_id: s.division_id,
          division_name: s.division_name || (s.division_id == 2 ? 'SE(ECE)-B' : 'SE(ECE)-A'),
          batch_name: s.batch_name || 'A1',
          // Theory Lectures Breakdown
          SS_TH: ss_th,
          DSA_TH: dsa_th,
          SDC_TH: sdc_th,
          FDS_TH: fds_th,
          PME_TH: pme_th,
          OEC_TH: oec_th,
          VEC_TH: vec_th,
          total_theory: total_theory,
          // Practical Lab Sessions Breakdown
          SDC_LAB: sdc_lab,
          DSA_LAB: dsa_lab,
          VSEC_LAB: vsec_lab,
          total_lab: total_lab,
          // Combined Grand Total
          total_accumulated_activities: total_accumulated_activities
        };
      });

      const reports = allCerts.map((c, idx) => {
        let ss_th = 0, dsa_th = 0, sdc_th = 0, fds_th = 0, pme_th = 0, oec_th = 0, vec_th = 0;
        let sdc_lab = 0, dsa_lab = 0, vsec_lab = 0;

        if (c.status === 'APPROVED') {
          if (c.subject_credits) {
            ss_th = c.subject_credits.SS_TH || 0;
            dsa_th = c.subject_credits.DSA_TH || 0;
            sdc_th = c.subject_credits.SDC_TH || 0;
            fds_th = c.subject_credits.FDS_TH || 0;
            pme_th = c.subject_credits.PME_TH || 0;
            oec_th = c.subject_credits.OEC_TH || 0;
            vec_th = c.subject_credits.VEC_TH || 0;

            sdc_lab = c.subject_credits.SDC_LAB || 0;
            dsa_lab = c.subject_credits.DSA_LAB || 0;
            vsec_lab = c.subject_credits.VSEC_LAB || 0;
          } else {
            const creds = parseInt(c.credited_lectures_count) || 5;
            const th = Math.ceil(creds * 0.6);
            const lab = creds - th;
            ss_th = Math.ceil(th * 0.4);
            dsa_th = Math.floor(th * 0.6);
            sdc_lab = Math.ceil(lab * 0.5);
            dsa_lab = Math.floor(lab * 0.5);
          }
        }

        const total_th = ss_th + dsa_th + sdc_th + fds_th + pme_th + oec_th + vec_th;
        const total_lab = sdc_lab + dsa_lab + vsec_lab;
        const total_act = total_th + total_lab;

        return {
          sr_no: idx + 1,
          id: c.id,
          student_name: c.student_name || 'Student',
          roll_no: c.roll_no || '01',
          prn_no: c.prn_no || '',
          division_name: c.division_name || 'SE(ECE)-A',
          batch_name: c.batch_name || 'A1',
          event_name: c.event_name || c.title || 'Event',
          category: c.category || 'Hackathon',
          certificate_date: c.certificate_date || '',
          status: c.status || 'PENDING',
          SS_TH: ss_th,
          DSA_TH: dsa_th,
          SDC_TH: sdc_th,
          FDS_TH: fds_th,
          PME_TH: pme_th,
          OEC_TH: oec_th,
          VEC_TH: vec_th,
          total_theory: total_th,
          SDC_LAB: sdc_lab,
          DSA_LAB: dsa_lab,
          VSEC_LAB: vsec_lab,
          total_lab: total_lab,
          total_activities: total_act
        };
      });

      return {
        students: allStudents,
        certificates: allCerts,
        reports: reports,
        cumulative_student_summary: cumulative_student_summary,
        success: true
      };
    }

    // 18. Direct Reset Password
    if (endpoint === '/api/auth/direct-reset-password' && method === 'POST') {
      const { student_id, new_password } = body;
      const st = (db.students || []).find(s => String(s.id) === String(student_id));
      if (st) {
        await saveRecord('activated_students',st.id,'PATCH',{new_password});
        return { success: true, message: 'Password reset for ' + st.name };
      }
      throw { message: 'Student not found' };
    }

    return { message: 'OK' };
  },

  get(endpoint) { return this.request(endpoint, { method: 'GET' }); },
  post(endpoint, data) { return this.request(endpoint, { method: 'POST', body: data }); },
  put(endpoint, data) { return this.request(endpoint, { method: 'PUT', body: data }); },
  delete(endpoint) { return this.request(endpoint, { method: 'DELETE' }); },
  del(endpoint) { return this.request(endpoint, { method: 'DELETE' }); }
};

if (typeof window !== 'undefined') {
  window.API = API;
  window.INITIAL_DB = INITIAL_DB;
  window.getLocalDB = getLocalDB;
  window.saveLocalDB = saveLocalDB;
  window.setSessionUser = setSessionUser;
  window.getSessionUser = getSessionUser;
}
if (typeof global !== 'undefined') {
  global.API = API;
  global.INITIAL_DB = INITIAL_DB;
  global.getLocalDB = getLocalDB;
  global.saveLocalDB = saveLocalDB;
  global.setSessionUser = setSessionUser;
  global.getSessionUser = getSessionUser;
}
