import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  Client,
  Databases,
  DatabasesIndexType,
  Permission,
  Query,
  Role,
  Storage,
} from "node-appwrite";

const ROOT = dirname(fileURLToPath(import.meta.url));

async function loadEnvFile(fileName) {
  let contents;
  try {
    contents = await readFile(resolve(ROOT, fileName), "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw new Error(`Unable to read ${fileName}: ${error.message}`);
  }

  for (const line of contents.split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match) continue;

    const [, name, rawValue] = match;
    if (process.env[name]?.trim()) continue;

    let value = rawValue.trim();
    const quote = value[0];
    if ((quote === '"' || quote === "'") && value.endsWith(quote)) {
      value = value.slice(1, -1);
      if (quote === '"') {
        value = value.replace(/\\n/g, "\n").replace(/\\r/g, "\r");
      }
    } else {
      value = value.replace(/\s+#.*$/, "").trim();
    }

    process.env[name] = value;
  }
}

await loadEnvFile(".env.setup");
await loadEnvFile(".env");

function firstConfiguredValue(names) {
  for (const name of names) {
    const value = process.env[name]?.trim();
    if (value) return value;
  }
  return "";
}

const config = {
  endpoint: firstConfiguredValue(["APPWRITE_ENDPOINT", "VITE_APPWRITE_ENDPOINT"]),
  projectId: firstConfiguredValue(["APPWRITE_PROJECT_ID", "VITE_APPWRITE_PROJECT_ID"]),
  databaseId: firstConfiguredValue(["APPWRITE_DATABASE_ID", "VITE_APPWRITE_DATABASE_ID"]),
  bucketId: firstConfiguredValue(["APPWRITE_BUCKET_ID", "VITE_APPWRITE_BUCKET_ID"]),
  apiKey: firstConfiguredValue(["APPWRITE_API_KEY", "VITE_APPWRITE_API_KEY"]),
};

const missingConfig = [
  !config.endpoint && "APPWRITE_ENDPOINT or VITE_APPWRITE_ENDPOINT",
  !config.projectId && "APPWRITE_PROJECT_ID or VITE_APPWRITE_PROJECT_ID",
  !config.databaseId && "APPWRITE_DATABASE_ID or VITE_APPWRITE_DATABASE_ID",
  !config.apiKey && "APPWRITE_API_KEY or VITE_APPWRITE_API_KEY",
].filter(Boolean);

if (missingConfig.length) {
  console.error("Missing required Appwrite environment variable(s):");
  for (const variableNames of missingConfig) {
    console.error(`  - ${variableNames}`);
  }
  process.exit(1);
}

try {
  const endpointUrl = new URL(config.endpoint);
  if (endpointUrl.protocol !== "https:" && endpointUrl.protocol !== "http:") {
    throw new Error("unsupported protocol");
  }
} catch {
  console.error("Invalid Appwrite endpoint. APPWRITE_ENDPOINT or VITE_APPWRITE_ENDPOINT must be a valid HTTP(S) URL.");
  process.exit(1);
}

const client = new Client()
  .setEndpoint(config.endpoint)
  .setProject(config.projectId)
  .setKey(config.apiKey);

const db = new Databases(client);
const storage = new Storage(client);
const DB = config.databaseId;
const perms = [
  Permission.read(Role.users()),
  Permission.create(Role.users()),
  Permission.update(Role.users()),
  Permission.delete(Role.users()),
];

const tables = [
  ["6b2d1694002d798ca642", "profiles", [["userId",100],["name",100],["email",150],["emailNormalized",150],["role",30],["department",100],["rollNo",50],["stream",50],["programme",150],["year",30],["section",20],["designation",80],["staffId",50],["shift",20],["contact",30],["photoId",100],["isActive","bool",false,true]]],
  ["complaints", "complaints", [["title",200],["description",2000],["category",80],["location",150],["status",30],["priority",30],["photoId",100],["completionPhotoId",100],["resolutionNote",1000],["createdBy",100],["createdByName",100],["assignedTo",100],["assignedToName",100],["department",100]]],
  ["replies", "replies", [["complaintId",100],["message",2000],["createdBy",100],["createdByName",100],["role",30]]],
  ["notices", "notices", [["title",200],["body",3000],["category",80],["department",100],["expiresAt",50],["createdBy",100],["createdByName",100],["imageUrl",2048],["externalLink",2048]]],
  ["events", "events", [["title",200],["description",2000],["date",50],["venue",150],["department",100],["status",30],["category",80],["startTime",50],["endTime",50],["capacity","int"],["registrationDeadline",50],["registrationType",30],["teamMin","int"],["teamMax","int"],["approvalNote",1000],["approvedBy",100],["approvedByName",100],["completedBy",100],["completedByName",100],["completedAt",50],["hallId",100],["hallName",150],["createdBy",100],["createdByName",100],["posterUrl",2048],["externalLink",2048]]],
  ["lost_found", "lost_found", [["title",200],["description",2000],["type",30],["location",150],["photoId",100],["status",30],["statusNote",1000],["statusUpdatedBy",100],["statusUpdatedByName",100],["statusUpdatedAt",50],["foundDate",30],["createdBy",100],["createdByName",100],["contact",100],["resolvedBy",100],["resolvedAt",50]]],
  ["notifications", "notifications", [["userId",100],["title",200],["message",1000],["link",200],["recordId",100],["isRead","bool"]]],
  ["late_entries", "late_entries", [["studentId",100],["studentName",100],["rollNo",50],["programme",150],["department",150],["stream",50],["shift",20],["year",30],["section",20],["date",20],["time",20],["reason",100],["markedBy",100],["markedByName",100],["markedByRole",50],["monthKey",20],["minutesLate","int"],["idCardStatus",30],["idCardCollectedBy",100],["idCardCollectedAt",50],["idCardReturnedBy",100],["idCardReturnedAt",50]]],
  ["classrooms", "classrooms", [["roomNumber",50,true],["block",50,true],["floor",50,true],["capacity","int",true],["roomType",60,true],["department",150,false],["status",30,true],["occupiedBy",150,false],["currentSubject",200,false],["occupiedUntil",50,false],["smartBoard","bool",false],["projector","bool",false],["wifi","bool",false],["airConditioned","bool",false],["createdBy",100,false],["createdByName",100,false],["bookable","bool",false]]],
  ["hall_bookings", "hall_bookings", [["hallId",100],["hallName",150],["date",20],["startTime",20],["endTime",20],["purpose",1000],["attendees","int"],["facilities",1000],["organizerId",100],["organizerName",100],["organizerRole",50],["department",100],["status",30],["approvalStage",30],["approvalNote",1000],["rejectionReason",1000],["approvedBy",100],["approvedByName",100],["approvedAt",50],["createdBy",100],["eventId",100],["eventTitle",200],["cancelledBy",100],["cancelledAt",50]]],
  ["gate_passes", "gate_passes", [["studentId",100],["studentName",100],["studentPhotoId",100],["rollNo",50],["programme",150],["department",100],["stream",50],["shift",30],["year",30],["section",20],["reason",1000],["destination",200],["outTime",50],["expectedReturn",50],["contact",30],["status",30],["approvedBy",100],["approvedByName",100],["approvedByRole",50],["rejectionReason",1000],["approvalNote",1000],["passCode",80],["exitTime",50],["returnTime",50],["latitude","float"],["longitude","float"],["distanceMeters","float"],["insideCampus","bool"],["locationAt",50],["locationActor",100],["verifiedBy",100],["verifiedByName",100],["verificationNote",1000],["createdBy",100]]],
  ["gate_pass_logs", "gate_pass_logs", [["passId",100],["studentId",100],["passCode",80],["action",30],["actorId",100],["actorName",100],["actorRole",50],["note",1000],["timestamp",50],["latitude","float"],["longitude","float"],["distanceMeters","float"],["insideCampus","bool"]]],
  ["student_locations", "student_locations", [["passId",100],["studentId",100],["studentName",100],["studentPhotoId",100],["rollNo",50],["department",100],["latitude","float"],["longitude","float"],["accuracyMeters","float"],["distanceMeters","float"],["insideCampus","bool"],["isSharing","bool"],["expiresAt",50],["timestamp",50]]],
  ["event_registrations", "event_registrations", [["eventId",100],["eventTitle",200],["organizerId",100],["studentId",100],["studentName",100],["studentPhotoId",100],["rollNo",50],["department",100],["programme",150],["year",30],["section",20],["registrationType",30],["teamName",100],["teamMembers",2000],["status",30],["attendanceTime",50],["attendanceCode",80],["feedbackRating","int"],["feedbackText",2000],["certificateCode",80],["certificateIssued","bool"]]],
  ["complaint_updates", "complaint_updates", [["complaintId",100],["status",30],["assignedTo",100],["assignedToName",100],["note",2000],["actorId",100],["actorName",100],["actorRole",50],["timestamp",50]]],
];

const indexes = [
  ["6b2d1694002d798ca642", "profiles_user_id", ["userId"]],
  ["6b2d1694002d798ca642", "profiles_email", ["email"]],
  ["6b2d1694002d798ca642", "profiles_email_normalized", ["emailNormalized"]],
  ["6b2d1694002d798ca642", "profiles_roll_no_role", ["rollNo", "role"]],
  ["6b2d1694002d798ca642", "profiles_role", ["role"]],
  ["6b2d1694002d798ca642", "profiles_role_department", ["role", "department"]],
  ["6b2d1694002d798ca642", "profiles_department", ["department"]],
  ["late_entries", "late_entries_date", ["date"]],
  ["late_entries", "late_entries_student_date", ["studentId", "date"]],
  ["late_entries", "late_entries_student_month", ["studentId", "monthKey"]],
  ["late_entries", "late_entries_department_month", ["department", "monthKey"]],
  ["late_entries", "late_entries_department_date", ["department", "date"]],
  ["late_entries", "late_entries_marker_date", ["markedBy", "date"]],
  ["late_entries", "late_entries_marker_month", ["markedBy", "monthKey"]],
  ["classrooms", "classrooms_status", ["status"]],
  ["classrooms", "classrooms_block", ["block"]],
  ["classrooms", "classrooms_room_type", ["roomType"]],
  ["classrooms", "classrooms_department", ["department"]],
  ["notices", "notices_department", ["department"]],
  ["notices", "notices_created_by", ["createdBy"]],
  ["events", "events_department", ["department"]],
  ["events", "events_created_by", ["createdBy"]],
  ["events", "events_date", ["date"]],
  ["events", "events_creator_date", ["createdBy", "date"]],
  ["complaints", "complaints_assigned_to", ["assignedTo"]],
  ["complaints", "complaints_created_by", ["createdBy"]],
  ["complaints", "complaints_department", ["department"]],
  ["complaints", "complaints_status", ["status"]],
  ["complaints", "complaints_department_status", ["department", "status"]],
  ["complaints", "complaints_creator_status", ["createdBy", "status"]],
  ["complaints", "complaints_assignment_status", ["assignedTo", "status"]],
  ["complaints", "complaints_assignment_priority", ["assignedTo", "priority", "status"]],
  ["replies", "replies_complaint_id", ["complaintId"]],
  ["notifications", "notifications_user_id", ["userId"]],
  ["notifications", "notifications_user_read", ["userId", "isRead"]],
  ["6b2d1694002d798ca642", "profiles_active_role", ["isActive", "role"]],
  ["classrooms", "classrooms_bookable_status", ["bookable", "status"]],
  ["hall_bookings", "bookings_hall_date", ["hallId", "date"]],
  ["hall_bookings", "bookings_event_id", ["eventId"]],
  ["hall_bookings", "bookings_created_by", ["createdBy"]],
  ["hall_bookings", "bookings_status", ["status"]],
  ["hall_bookings", "bookings_department_date", ["department", "date"]],
  ["hall_bookings", "bookings_status_date", ["status", "date"]],
  ["hall_bookings", "bookings_status_date_start", ["status", "date", "startTime"]],
  ["gate_passes", "gate_passes_code", ["passCode"], DatabasesIndexType.Unique],
  ["gate_passes", "gate_passes_status", ["status"]],
  ["gate_passes", "gate_passes_student_status", ["studentId", "status"]],
  ["gate_passes", "gate_passes_department_status", ["department", "status"]],
  ["gate_passes", "gate_passes_expected_return_status", ["expectedReturn", "status"]],
  ["gate_pass_logs", "gate_logs_pass_time", ["passId", "timestamp"]],
  ["gate_pass_logs", "gate_logs_student_time", ["studentId", "timestamp"]],
  ["student_locations", "locations_pass_time", ["passId", "timestamp"]],
  ["student_locations", "locations_student_time", ["studentId", "timestamp"]],
  ["student_locations", "locations_sharing_time", ["isSharing", "timestamp"]],
  ["event_registrations", "registrations_event_student", ["eventId", "studentId"], DatabasesIndexType.Unique],
  ["event_registrations", "registrations_organizer_status", ["organizerId", "status"]],
  ["event_registrations", "registrations_event_status", ["eventId", "status"]],
  ["event_registrations", "registrations_student", ["studentId"]],
  ["event_registrations", "registrations_attendance_code", ["attendanceCode"], DatabasesIndexType.Unique],
  ["events", "events_status_date", ["status", "date"]],
  ["complaint_updates", "complaint_updates_complaint_time", ["complaintId", "timestamp"]],
];

const summary = {
  collectionsCreated: [],
  collectionsExisting: [],
  attributesCreated: [],
  attributesExisting: [],
  indexesCreated: [],
  indexesExisting: [],
  storageBucketsCreated: [],
  storageBucketsUpdated: [],
  legacyEventsPublished: 0,
};

async function ensurePhotoBucket() {
  if (!config.bucketId) {
    const existing = await storage.listBuckets({ queries: [Query.limit(100)] });
    const matching = existing.buckets.find((bucket) => bucket.name.toLowerCase() === "complaint-photos"
      || bucket.name.toLowerCase() === "campusos photos");
    if (!matching) {
      throw new Error("No photo bucket ID is configured and no existing complaint-photos bucket was found. Set VITE_APPWRITE_BUCKET_ID in .env to an existing bucket ID.");
    }
    config.bucketId = matching.$id;
    console.log(`Reusing existing photo bucket: ${config.bucketId}`);
  }
  const settings = {
    bucketId: config.bucketId,
    name: "CampusOS Photos",
    permissions: [Permission.create(Role.users())],
    fileSecurity: true,
    enabled: true,
    maximumFileSize: 5 * 1024 * 1024,
    allowedFileExtensions: ["jpg", "jpeg", "png", "webp"],
    stripMetadata: true,
  };
  try {
    await storage.createBucket(settings);
    summary.storageBucketsCreated.push(config.bucketId);
    console.log(`Created private photo bucket: ${config.bucketId}`);
  } catch (error) {
    if (![403, 409].includes(getErrorCode(error))) throw error;
    await storage.getBucket(config.bucketId);
    await storage.updateBucket(settings);
    summary.storageBucketsUpdated.push(config.bucketId);
    console.log(`Updated photo bucket permissions: ${config.bucketId}`);
  }
}

function getErrorCode(error) {
  return Number(error?.code ?? error?.statusCode);
}

async function ensureCollection(id, name) {
  try {
    await db.createCollection(DB, id, name, perms);
    summary.collectionsCreated.push(name);
    console.log(`Created collection: ${name}`);
  } catch (error) {
    if (getErrorCode(error) !== 409) throw error;
    summary.collectionsExisting.push(name);
    console.log(`Collection already exists: ${name}`);
  }
}

async function ensureAttributes(id, name, attributes) {
  for (const [key, sizeOrType, required = false, defaultValue = null] of attributes) {
    try {
      if (sizeOrType === "int") {
        await db.createIntegerAttribute(DB, id, key, Boolean(required));
      } else if (sizeOrType === "float") {
        await db.createFloatAttribute(DB, id, key, Boolean(required));
      } else if (sizeOrType === "bool") {
        await db.createBooleanAttribute(DB, id, key, Boolean(required), required ? undefined : defaultValue);
      } else {
        await db.createStringAttribute(DB, id, key, sizeOrType, Boolean(required));
      }
      summary.attributesCreated.push(`${name}.${key}`);
      console.log(`  Created attribute: ${key}`);
    } catch (error) {
      if (getErrorCode(error) !== 409) throw error;
      summary.attributesExisting.push(`${name}.${key}`);
      console.log(`  Attribute already exists: ${key}`);
    }
  }
}

async function ensureIndex(collectionId, key, attributes, indexType = DatabasesIndexType.Key) {
  try {
    await db.createIndex(DB, collectionId, key, indexType, attributes);
    summary.indexesCreated.push(`${collectionId}.${key}`);
    console.log(`Created index: ${key}`);
  } catch (error) {
    if (getErrorCode(error) !== 409) throw error;
    summary.indexesExisting.push(`${collectionId}.${key}`);
    console.log(`Index already exists: ${key}`);
  }
}

async function publishLegacyEvents() {
  let cursor = "";
  while (true) {
    const queries = [Query.orderAsc("$id"), Query.limit(100)];
    if (cursor) queries.push(Query.cursorAfter(cursor));
    const page = await db.listDocuments(DB, "events", queries);
    for (const event of page.documents) {
      if (event.status) continue;
      await db.updateDocument(DB, "events", event.$id, { status: "approved" });
      summary.legacyEventsPublished += 1;
    }
    if (page.documents.length < 100) break;
    cursor = page.documents[page.documents.length - 1].$id;
  }
}

async function normalizeLegacyComplaintStatuses() {
  const legacyStatuses = new Map([
    ["Pending", "open"],
    ["Open", "open"],
    ["In Progress", "in_progress"],
    ["Resolved", "resolved"],
    ["Rejected", "closed"],
  ]);
  let cursor = "";
  while (true) {
    const queries = [Query.orderAsc("$id"), Query.limit(100)];
    if (cursor) queries.push(Query.cursorAfter(cursor));
    const page = await db.listDocuments(DB, "complaints", queries);
    for (const complaint of page.documents) {
      const status = legacyStatuses.get(complaint.status);
      if (!status || status === complaint.status) continue;
      await db.updateDocument(DB, "complaints", complaint.$id, { status });
    }
    if (page.documents.length < 100) break;
    cursor = page.documents[page.documents.length - 1].$id;
  }
}

async function setup() {
  for (const [id, name, attributes] of tables) {
    await ensureCollection(id, name);
    await ensureAttributes(id, name, attributes);
  }

  await new Promise((resolvePromise) => setTimeout(resolvePromise, 5000));
  await publishLegacyEvents();
  await normalizeLegacyComplaintStatuses();
  for (const [collectionId, key, attributes, indexType = DatabasesIndexType.Key] of indexes) {
    await ensureIndex(collectionId, key, attributes, indexType);
  }
  await ensurePhotoBucket();

  console.log("\nSetup complete.");
  console.log(`Collections created: ${summary.collectionsCreated.length}; already existed: ${summary.collectionsExisting.length}`);
  console.log(`Attributes created: ${summary.attributesCreated.length}; already existed: ${summary.attributesExisting.length}`);
  console.log(`Indexes created: ${summary.indexesCreated.length}; already existed: ${summary.indexesExisting.length}`);
  console.log(`Photo buckets created: ${summary.storageBucketsCreated.length}; updated: ${summary.storageBucketsUpdated.length}`);
  console.log(`Legacy events published: ${summary.legacyEventsPublished}`);
}

try {
  await setup();
} catch (error) {
  const code = getErrorCode(error);
  console.error(`Setup failed${code ? ` (Appwrite ${code})` : ""}: ${error.message}`);
  process.exitCode = 1;
}
