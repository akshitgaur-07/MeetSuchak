// seed.js
// This script pre-populates the database with all NIC Chhattisgarh
// officials, departments, sub-departments, designations, projects,
// and project members.
//
// Run with: npx prisma db seed
//
// Order of insertion (respects foreign key constraints):
// 1. department
// 2. designations
// 3. sub_departments
// 4. users (SIO first, then HODs, then officers)
// 5. projects
// 6. project_members

import { PrismaClient } from "../generated/prisma/client.js";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import bcrypt from "bcryptjs";
import dotenv from "dotenv";

dotenv.config();

const adapter = new PrismaMariaDb({
  host: process.env.DATABASE_HOST,
  user: process.env.DATABASE_USER,
  password: process.env.DATABASE_PASSWORD,
  database: process.env.DATABASE_NAME,
  connectionLimit: 5,
  allowPublicKeyRetrieval: true,
  ssl: false,
});

const prisma = new PrismaClient({ adapter });

// Default password for all users
// They should change this on first login
const DEFAULT_PASSWORD = "NIC@12345";
const DEFAULT_PLACE = "Raipur, Chhattisgarh";

async function main() {
  console.log("🌱 Starting database seed...\n");

  // Hash the default password once
  // saltRounds: 10 is the industry standard balance
  // between security and performance
  const hashedPassword = await bcrypt.hash(DEFAULT_PASSWORD, 10);

  // ─────────────────────────────────────────────
  // STEP 1 — Create Department
  // ─────────────────────────────────────────────
  console.log("📁 Creating department...");

  const department = await prisma.department.upsert({
    where: { dept_name: "NIC Chhattisgarh" },
    update: {},
    create: { dept_name: "NIC Chhattisgarh" },
  });

  console.log(`   ✅ Department: ${department.dept_name}\n`);

  // ─────────────────────────────────────────────
  // STEP 2 — Create Designations
  // ─────────────────────────────────────────────
  console.log("🎖️  Creating designations...");

  const designationData = [
    { designation_name: "Scientist-G", can_create_meeting: true },
    { designation_name: "Scientist-F", can_create_meeting: true },
    { designation_name: "Scientist-E", can_create_meeting: true },
    { designation_name: "Scientist-D", can_create_meeting: true },
    { designation_name: "Scientist-C", can_create_meeting: true },
    { designation_name: "Scientist-B", can_create_meeting: true },
  ];

  const designations = {};
  for (const d of designationData) {
    const designation = await prisma.designation.upsert({
      where: { designation_name: d.designation_name },
      update: {},
      create: d,
    });
    designations[d.designation_name] = designation.designation_id;
    console.log(`   ✅ ${designation.designation_name}`);
  }
  console.log();

  // ─────────────────────────────────────────────
  // STEP 3 — Create Sub-departments
  // ─────────────────────────────────────────────
  console.log("🏢 Creating sub-departments...");

  const subDeptNames = [
    "Panchayat",
    "Education",
    "GAD",
    "Network",
    "Finance",
    "Food",
    "Election",
    "Transport",
    "Tribal",
    "Revenue",
    "Health",
  ];

  const subDepts = {};
  for (const name of subDeptNames) {
    // sub_dept_name is not unique in schema
    // so we check if it exists first, then create if not
    let subDept = await prisma.sub_department.findFirst({
      where: { sub_dept_name: name, dept_id: department.dept_id },
    });

    if (!subDept) {
      subDept = await prisma.sub_department.create({
        data: {
          sub_dept_name: name,
          dept_id: department.dept_id,
        },
      });
    }

    subDepts[name] = subDept.sub_dept_id;
    console.log(`   ✅ ${name}`);
  }
  console.log();

  // ─────────────────────────────────────────────
  // STEP 4 — Create Users
  // Order: SIO first → HODs → Officers
  // Because HODs need SIO's id as reporting_officer
  // And officers need HOD's id as reporting_officer
  // ─────────────────────────────────────────────
  console.log("👤 Creating SIO...");

  // ── SIO (Top Level) ──────────────────────────
  const sio = await prisma.users.upsert({
    where: { email: "sio-cg@nic.in" },
    update: {},
    create: {
      name: "Tej Narayan Singh",
      email: "sio-cg@nic.in",
      password: hashedPassword,
      posted_place: DEFAULT_PLACE,
      designation_id: designations["Scientist-G"],
      reporting_officer: null,
      sub_dept_id: null,
    },
  });
  console.log(`   ✅ SIO: ${sio.name}\n`);

  // ── HODs ─────────────────────────────────────
  console.log("👤 Creating HODs...");

  const hodData = [
    {
      name: "P. Ramarao",
      email: "pramarao@nic.in",
      designation: "Scientist-F",
      sub_dept: "Panchayat",
    },
    {
      name: "Ashok Kumar Banjare",
      email: "abanjare@nic.in",
      designation: "Scientist-F",
      sub_dept: "Education",
    },
    {
      name: "Ashok Maurya",
      email: "amaurya@nic.in",
      designation: "Scientist-F",
      sub_dept: "GAD",
    },
    {
      name: "Lal Bahadur Singh",
      email: "lbs@nic.in",
      designation: "Scientist-F",
      sub_dept: "Network",
    },
    {
      name: "Shishir Raizada",
      email: "raizada.s@nic.in",
      designation: "Scientist-F",
      sub_dept: "Finance",
    },
    {
      name: "Pradeep Kumar Mishra",
      email: "pkmishra@nic.in",
      designation: "Scientist-F",
      sub_dept: "Food",
    },
    {
      name: "Pankaj Samuel Gajbhiye",
      email: "ps.gajbhiye@nic.in",
      designation: "Scientist-F",
      sub_dept: "Election",
    },
    {
      name: "Arvind Yadav",
      email: "arvind.yadav@nic.in",
      designation: "Scientist-F",
      sub_dept: "Transport",
    },
    {
      name: "Satyesh Kumar Sharma",
      email: "satyesh@nic.in",
      designation: "Scientist-E",
      sub_dept: "Tribal",
    },
    {
      name: "M. Sreenadh",
      email: "srinadh@nic.in",
      designation: "Scientist-E",
      sub_dept: "Revenue",
    },
    {
      name: "Manish Kumar Kochar",
      email: "mkochar@nic.in",
      designation: "Scientist-E",
      sub_dept: "Health",
    },
  ];

  const hods = {};
  for (const hod of hodData) {
    const user = await prisma.users.upsert({
      where: { email: hod.email },
      update: {},
      create: {
        name: hod.name,
        email: hod.email,
        password: hashedPassword,
        posted_place: DEFAULT_PLACE,
        designation_id: designations[hod.designation],
        reporting_officer: sio.id,
        sub_dept_id: subDepts[hod.sub_dept],
      },
    });
    hods[hod.sub_dept] = user;
    console.log(`   ✅ HOD (${hod.sub_dept}): ${user.name}`);
  }
  console.log();

  // ── Assigned Officers ─────────────────────────
  console.log("👥 Creating assigned officers...");

  const officerData = [
    // Panchayat
    { name: "Abhijeet Kaushik", email: "abhijeet.k@nic.in", designation: "Scientist-D", sub_dept: "Panchayat" },
    { name: "Rishi Kumar Rai", email: "rai.rishi@nic.in", designation: "Scientist-C", sub_dept: "Panchayat" },
    // Education
    { name: "Lalita Verma", email: "lalita.verma@nic.in", designation: "Scientist-C", sub_dept: "Education" },
    // GAD
    { name: "Shreekant Pande", email: "shreekant.pande@nic.in", designation: "Scientist-D", sub_dept: "GAD" },
    { name: "Pratik Chandrakar", email: "pratik.chandrakar@nic.in", designation: "Scientist-D", sub_dept: "GAD" },
    { name: "Amit Agrawal", email: "amit.agrawal@nic.in", designation: "Scientist-C", sub_dept: "GAD" },
    // Finance
    { name: "Saurabh Dubey", email: "saurabh.dubey@nic.in", designation: "Scientist-D", sub_dept: "Finance" },
    { name: "Niharika Nayak", email: "niharika.nayak@nic.in", designation: "Scientist-B", sub_dept: "Finance" },
    // Food
    { name: "Anand Kumar Soni", email: "anand.soni@nic.in", designation: "Scientist-D", sub_dept: "Food" },
    // Election
    { name: "Aseem Kumar Thawait", email: "aseem.thawait@nic.in", designation: "Scientist-D", sub_dept: "Election" },
    // Transport
    { name: "Amit Kumar Dewangan", email: "amit.dewangan@nic.in", designation: "Scientist-D", sub_dept: "Transport" },
    // Tribal
    { name: "Jyoti Sharma", email: "jyoti.soni@nic.in", designation: "Scientist-C", sub_dept: "Tribal" },
    // Revenue
    { name: "Upendra Singh Chandel", email: "singh.upendra@nic.in", designation: "Scientist-D", sub_dept: "Revenue" },
    { name: "Abhilasha Soni", email: "abhilasha.soni@nic.in", designation: "Scientist-C", sub_dept: "Revenue" },
    // Health
    { name: "Sanjay Kumar Kashyap", email: "kashyap.sk@nic.in", designation: "Scientist-D", sub_dept: "Health" },
    { name: "Lokesh Khade", email: "lokesh.khade@nic.in", designation: "Scientist-D", sub_dept: "Health" },
    { name: "Aradhana Thawait", email: "thawait.aradhana@nic.in", designation: "Scientist-C", sub_dept: "Health" },
  ];

  const officers = {};
  for (const officer of officerData) {
    const hod = hods[officer.sub_dept];
    const user = await prisma.users.upsert({
      where: { email: officer.email },
      update: {},
      create: {
        name: officer.name,
        email: officer.email,
        password: hashedPassword,
        posted_place: DEFAULT_PLACE,
        designation_id: designations[officer.designation],
        reporting_officer: hod.id,
        sub_dept_id: subDepts[officer.sub_dept],
      },
    });
    if (!officers[officer.sub_dept]) officers[officer.sub_dept] = [];
    officers[officer.sub_dept].push(user);
    console.log(`   ✅ Officer (${officer.sub_dept}): ${user.name}`);
  }
  console.log();

  // ─────────────────────────────────────────────
  // STEP 5 — Create Projects
  // ─────────────────────────────────────────────
  console.log("📋 Creating projects...");

  const projectData = [
    // Panchayat
    { name: "Rajbhasha Adhikari NIC CG", sub_dept: "Panchayat" },
    { name: "Panchayat & Rural Development", sub_dept: "Panchayat" },
    { name: "RES Computerization", sub_dept: "Panchayat" },
    { name: "Agriculture & Allied Depts", sub_dept: "Panchayat" },
    { name: "CG Housing Board", sub_dept: "Panchayat" },
    { name: "Town & Country Planning / e-Awas", sub_dept: "Panchayat" },
    { name: "IGKV", sub_dept: "Panchayat" },
    { name: "e-Procurement CPPP", sub_dept: "Panchayat" },
    // Education
    { name: "IVFRT", sub_dept: "Education" },
    { name: "e-Forensics & e-Prosecution", sub_dept: "Education" },
    { name: "ICT Support Home Dept / PHQ", sub_dept: "Education" },
    { name: "e-Prisons", sub_dept: "Education" },
    { name: "ICT Support Women & Child Dev", sub_dept: "Education" },
    { name: "ICT Support Sainik Welfare", sub_dept: "Education" },
    { name: "Unified Digital School Education", sub_dept: "Education" },
    { name: "Pre-Matric Scholarship", sub_dept: "Education" },
    { name: "CGBSE Computerization", sub_dept: "Education" },
    // GAD
    { name: "NIC Mini Cloud", sub_dept: "GAD" },
    { name: "Web Services Division", sub_dept: "GAD" },
    { name: "Registrar Firms & Societies", sub_dept: "GAD" },
    { name: "IAS Establishment / Sparrow", sub_dept: "GAD" },
    { name: "GAD Portal", sub_dept: "GAD" },
    { name: "Janchaupal", sub_dept: "GAD" },
    { name: "e-Samadhan", sub_dept: "GAD" },
    { name: "Jandarshan", sub_dept: "GAD" },
    { name: "RTI Online", sub_dept: "GAD" },
    { name: "e-Office / Sparrow / AEBAS", sub_dept: "GAD" },
    // Network
    { name: "Network Division", sub_dept: "Network" },
    // Finance
    { name: "State Integrated Finance System", sub_dept: "Finance" },
    { name: "CG State Excise Computerization", sub_dept: "Finance" },
    { name: "Sports & Youth Welfare", sub_dept: "Finance" },
    // Food
    { name: "Food & PDS / Paddy Procurement", sub_dept: "Food" },
    { name: "One Nation One Ration Card", sub_dept: "Food" },
    { name: "Forest Dept Computerization", sub_dept: "Food" },
    { name: "PWD Computerization", sub_dept: "Food" },
    { name: "PHED Computerization", sub_dept: "Food" },
    // Election
    { name: "ICT Support Chief Electoral Officer", sub_dept: "Election" },
    { name: "State Election Commission", sub_dept: "Election" },
    { name: "Social Welfare / NSAP", sub_dept: "Election" },
    { name: "Legal Metrology", sub_dept: "Election" },
    { name: "Directorate of Public Relations", sub_dept: "Election" },
    { name: "AMC Hardware Management", sub_dept: "Election" },
    { name: "eSAM", sub_dept: "Election" },
    // Transport
    { name: "Transport Department", sub_dept: "Transport" },
    { name: "IRAD / eDAR", sub_dept: "Transport" },
    { name: "Urban Admin & Dev Dept", sub_dept: "Transport" },
    { name: "State Minorities Commission", sub_dept: "Transport" },
    // Tribal
    { name: "Training Division", sub_dept: "Tribal" },
    { name: "Tribal Development Dept", sub_dept: "Tribal" },
    { name: "CG VidhanSabha", sub_dept: "Tribal" },
    { name: "Commercial Tax / VAT & GST", sub_dept: "Tribal" },
    { name: "Labour Dept", sub_dept: "Tribal" },
    { name: "Media Coordinator", sub_dept: "Tribal" },
    // Revenue
    { name: "Revenue & DM / Bhuiyan & Bhunaksha", sub_dept: "Revenue" },
    { name: "Govt Press & e-Gazette", sub_dept: "Revenue" },
    { name: "ICT Support Registration / NGDRS", sub_dept: "Revenue" },
    // Health
    { name: "Health & Family Welfare / CGMSC", sub_dept: "Health" },
    { name: "Technical Education", sub_dept: "Health" },
    { name: "Employment Exchange", sub_dept: "Health" },
    { name: "ICT Support Raj Bhavan", sub_dept: "Health" },
    { name: "Court Case Monitoring System", sub_dept: "Health" },
  ];

  const projects = [];
  for (const p of projectData) {
    const hod = hods[p.sub_dept];
    const project = await prisma.project.upsert({
      where: { project_name: p.name },
      update: {},
      create: {
        project_name: p.name,
        sub_dept_id: subDepts[p.sub_dept],
        hod_id: hod.id,
      },
    });
    projects.push({ ...project, sub_dept: p.sub_dept });
    console.log(`   ✅ [${p.sub_dept}] ${project.project_name}`);
  }
  console.log();

  // ─────────────────────────────────────────────
  // STEP 6 — Create Project Members
  // Every project has:
  // - SIO (in every project)
  // - HOD of that sub-dept
  // - All assigned officers of that sub-dept
  // ─────────────────────────────────────────────
  console.log("👥 Assigning project members...");

  for (const project of projects) {
    const hod = hods[project.sub_dept];
    const subDeptOfficers = officers[project.sub_dept] || [];

    // Build unique member list: SIO + HOD + officers
    const uniqueMemberIds = [...new Set([
      sio.id,
      hod.id,
      ...subDeptOfficers.map((o) => o.id),
    ])];

    for (const userId of uniqueMemberIds) {
      await prisma.project_member.upsert({
        where: {
          user_id_project_id: {
            user_id: userId,
            project_id: project.project_id,
          },
        },
        update: {},
        create: {
          user_id: userId,
          project_id: project.project_id,
        },
      });
    }

    console.log(`   ✅ [${project.sub_dept}] ${project.project_name} → ${uniqueMemberIds.length} members`);
  }

  console.log("\n✅ Database seeded successfully!");
  console.log("─────────────────────────────────────────────");
  console.log(`   Department   : 1`);
  console.log(`   Sub-depts    : ${subDeptNames.length}`);
  console.log(`   Designations : ${designationData.length}`);
  console.log(`   Users        : ${1 + hodData.length + officerData.length} (1 SIO + ${hodData.length} HODs + ${officerData.length} Officers)`);
  console.log(`   Projects     : ${projectData.length}`);
  console.log("─────────────────────────────────────────────");
  console.log(`   Default password: ${DEFAULT_PASSWORD}`);
  console.log("─────────────────────────────────────────────\n");
}

main()
  .catch((e) => {
    console.error("❌ Seed failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });