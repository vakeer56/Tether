import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { EmergencyRequest } from '../models/EmergencyRequest.js';
import { InventoryItem } from '../models/InventoryItem.js';
import { LendingAgreement, generateAgreementCode } from '../models/LendingAgreement.js';
import { MatchResult } from '../models/MatchResult.js';
import { Notification } from '../models/Notification.js';
import { Organization } from '../models/Organization.js';
import { Reservation } from '../models/Reservation.js';
import { User } from '../models/User.js';

export const PHASE7_DEMO_DB_URI =
  process.env.PHASE7_DEMO_MONGODB_URI || 'mongodb://127.0.0.1:27017/tether_phase7_demo';

// Synthetic demonstration password — strictly separate from any production credentials
export const PHASE7_DEMO_PASSWORD = 'DemoPass2026!';

/**
 * 18 Fictional Industrial Organizations across Nagpur Industrial Clusters
 * (10 Manufacturing Factories, 5 Spare-Part Dealers, 3 Repair & Maintenance Shops).
 * Coordinates are approximate demonstration locations around Nagpur, Maharashtra, India.
 */
const DEMO_ORGANIZATIONS = [
  // --- 10 Manufacturing Factories ---
  {
    key: 'factory_a',
    name: 'Vidarbha Precision CNC Works (Demo)',
    type: 'factory',
    address: 'Plot F-14, Hingna MIDC, Nagpur, Maharashtra 440016',
    location: { type: 'Point', coordinates: [78.9902, 21.0955] },
    contact: { phone: '+91-712-2345101', email: 'factorya@vidarbhacnc.demo.local', contactPerson: 'Ananya Deshmukh' },
    verificationStatus: 'verified',
    userEmail: 'factorya@vidarbhacnc.demo.local',
    userName: 'Ananya Deshmukh (Factory A)',
  },
  {
    key: 'factory_b',
    name: 'Nagpur Industrial Automation Pvt Ltd (Demo)',
    type: 'factory',
    address: 'Plot C-22, Hingna MIDC, Nagpur, Maharashtra 440016',
    location: { type: 'Point', coordinates: [78.9975, 21.0992] },
    contact: { phone: '+91-712-2345102', email: 'factoryb@nagpurauto.demo.local', contactPerson: 'Rohan Kulkarni' },
    verificationStatus: 'verified',
    userEmail: 'factoryb@nagpurauto.demo.local',
    userName: 'Rohan Kulkarni (Factory B)',
  },
  {
    key: 'factory_c',
    name: 'Hingna Automotive Pressings Ltd (Demo)',
    type: 'factory',
    address: 'Plot E-09, Hingna MIDC Phase II, Nagpur, Maharashtra 440016',
    location: { type: 'Point', coordinates: [79.0042, 21.0912] },
    contact: { phone: '+91-712-2345103', email: 'ops@hingnapressings.demo.local', contactPerson: 'Prakash Gawande' },
    verificationStatus: 'verified',
    userEmail: 'ops@hingnapressings.demo.local',
    userName: 'Prakash Gawande',
  },
  {
    key: 'factory_d',
    name: 'Butibori Heavy Forgings & Gears (Demo)',
    type: 'factory',
    address: 'Plot B-41, Butibori MIDC, Nagpur, Maharashtra 441122',
    location: { type: 'Point', coordinates: [78.9885, 20.9165] },
    contact: { phone: '+91-712-2345104', email: 'maint@butiboriforgings.demo.local', contactPerson: 'Sandeep Wagh' },
    verificationStatus: 'verified',
    userEmail: 'maint@butiboriforgings.demo.local',
    userName: 'Sandeep Wagh',
  },
  {
    key: 'factory_e',
    name: 'Butibori Polymer Extrusions Pvt Ltd (Demo)',
    type: 'factory',
    address: 'Plot D-18, Butibori MIDC, Nagpur, Maharashtra 441122',
    location: { type: 'Point', coordinates: [78.9990, 20.9240] },
    contact: { phone: '+91-712-2345105', email: 'plant@butiboripolymers.demo.local', contactPerson: 'Neha Chavan' },
    verificationStatus: 'verified',
    userEmail: 'plant@butiboripolymers.demo.local',
    userName: 'Neha Chavan',
  },
  {
    key: 'factory_f',
    name: 'MIHAN Aero-Components Manufacturing (Demo)',
    type: 'factory',
    address: 'Sector 4, MIHAN SEZ, Nagpur, Maharashtra 441108',
    location: { type: 'Point', coordinates: [79.0485, 21.0532] },
    contact: { phone: '+91-712-2345106', email: 'eng@mihanaero.demo.local', contactPerson: 'Siddharth Rao' },
    verificationStatus: 'verified',
    userEmail: 'eng@mihanaero.demo.local',
    userName: 'Siddharth Rao',
  },
  {
    key: 'factory_g',
    name: 'MIHAN Precision Hydraulics Ltd (Demo)',
    type: 'factory',
    address: 'Sector 7, MIHAN Industrial Area, Nagpur, Maharashtra 441108',
    location: { type: 'Point', coordinates: [79.0552, 21.0478] },
    contact: { phone: '+91-712-2345107', email: 'ops@mihanhydraulics.demo.local', contactPerson: 'Kavita Nair' },
    verificationStatus: 'verified',
    userEmail: 'ops@mihanhydraulics.demo.local',
    userName: 'Kavita Nair',
  },
  {
    key: 'factory_h',
    name: 'Kalmeshwar Precision Foundry (Demo)',
    type: 'factory',
    address: 'Plot K-12, Kalmeshwar MIDC, Nagpur, Maharashtra 441501',
    location: { type: 'Point', coordinates: [78.9110, 21.2315] },
    contact: { phone: '+91-712-2345108', email: 'ops@kalmeshwarfoundry.demo.local', contactPerson: 'Devendra Kale' },
    verificationStatus: 'verified',
    userEmail: 'ops@kalmeshwarfoundry.demo.local',
    userName: 'Devendra Kale (New Borrower)',
  },
  {
    key: 'factory_i',
    name: 'Kalmeshwar Textile Looms & Spindles (Demo)',
    type: 'factory',
    address: 'Plot K-27, Kalmeshwar Industrial Estate, Nagpur, Maharashtra 441501',
    location: { type: 'Point', coordinates: [78.9195, 21.2248] },
    contact: { phone: '+91-712-2345109', email: 'maint@kalmeshwartextiles.demo.local', contactPerson: 'Meenal Joshi' },
    verificationStatus: 'verified',
    userEmail: 'maint@kalmeshwartextiles.demo.local',
    userName: 'Meenal Joshi',
  },
  {
    key: 'factory_j',
    name: 'Wadi Industrial Packaging Systems (Demo)',
    type: 'factory',
    address: 'Plot W-05, Wadi Industrial Belt, Amravati Rd, Nagpur 440023',
    location: { type: 'Point', coordinates: [78.9960, 21.1520] },
    contact: { phone: '+91-712-2345110', email: 'ops@wadipackaging.demo.local', contactPerson: 'Rajesh Bhosale' },
    verificationStatus: 'verified',
    userEmail: 'ops@wadipackaging.demo.local',
    userName: 'Rajesh Bhosale',
  },

  // --- 5 Industrial Spare-Part Dealers ---
  {
    key: 'dealer_1',
    name: 'Central India Bearings & Spares (Demo)',
    type: 'dealer',
    address: 'Shop 7, MIDC Main Road, Hingna, Nagpur, Maharashtra 440016',
    location: { type: 'Point', coordinates: [78.9854, 21.0918] },
    contact: { phone: '+91-712-2345201', email: 'sales@centralbearings.demo.local', contactPerson: 'Vikram Joshi' },
    verificationStatus: 'verified',
    userEmail: 'sales@centralbearings.demo.local',
    userName: 'Vikram Joshi',
  },
  {
    key: 'dealer_2',
    name: 'Nagpur Industrial Drives & Motors Hub (Demo)',
    type: 'dealer',
    address: 'Plot M-03, Hingna T-Point, Nagpur, Maharashtra 440016',
    location: { type: 'Point', coordinates: [79.0085, 21.1045] },
    contact: { phone: '+91-712-2345202', email: 'sales@nagpurdrives.demo.local', contactPerson: 'Amitabh Verma' },
    verificationStatus: 'verified',
    userEmail: 'sales@nagpurdrives.demo.local',
    userName: 'Amitabh Verma',
  },
  {
    key: 'dealer_3',
    name: 'Vidarbha Fluid Power & Valve House (Demo)',
    type: 'dealer',
    address: 'Commercial Complex 11, Butibori MIDC, Nagpur, Maharashtra 441122',
    location: { type: 'Point', coordinates: [78.9922, 20.9310] },
    contact: { phone: '+91-712-2345203', email: 'sales@vidarbhafluid.demo.local', contactPerson: 'Deepak Meshram' },
    verificationStatus: 'verified',
    userEmail: 'sales@vidarbhafluid.demo.local',
    userName: 'Deepak Meshram',
  },
  {
    key: 'dealer_4',
    name: 'Orange City Sensors & Controls (Demo)',
    type: 'dealer',
    address: 'Plot A-19, Wadi Commercial Zone, Nagpur, Maharashtra 440023',
    location: { type: 'Point', coordinates: [79.0120, 21.1480] },
    contact: { phone: '+91-712-2345204', email: 'sales@orangecitysensors.demo.local', contactPerson: 'Pooja Tiwari' },
    verificationStatus: 'verified',
    userEmail: 'sales@orangecitysensors.demo.local',
    userName: 'Pooja Tiwari',
  },
  {
    key: 'dealer_5',
    name: 'MIHAN MRO Electricals & Belts Supply (Demo)',
    type: 'dealer',
    address: 'Logistics Arcade 4, MIHAN, Nagpur, Maharashtra 441108',
    location: { type: 'Point', coordinates: [79.0420, 21.0615] },
    contact: { phone: '+91-712-2345205', email: 'sales@mihanmro.demo.local', contactPerson: 'Harshad Patwardhan' },
    verificationStatus: 'verified',
    userEmail: 'sales@mihanmro.demo.local',
    userName: 'Harshad Patwardhan',
  },

  // --- 3 Repair & Maintenance Shops ---
  {
    key: 'repair_1',
    name: 'Deccan Spindle & Motor Rebuilders (Demo)',
    type: 'repair_shop',
    address: 'Gala 12, Sector B, Hingna MIDC, Nagpur, Maharashtra 440016',
    location: { type: 'Point', coordinates: [78.9940, 21.0860] },
    contact: { phone: '+91-712-2345301', email: 'service@deccanspindle.demo.local', contactPerson: 'Suresh Tiwari' },
    verificationStatus: 'verified',
    userEmail: 'service@deccanspindle.demo.local',
    userName: 'Suresh Tiwari',
  },
  {
    key: 'repair_2',
    name: 'Butibori Hydraulic & Pump Overhaul Works (Demo)',
    type: 'repair_shop',
    address: 'Workshop 8, Butibori MIDC, Nagpur, Maharashtra 441122',
    location: { type: 'Point', coordinates: [78.9850, 20.9210] },
    contact: { phone: '+91-712-2345302', email: 'service@butiborihydraulics.demo.local', contactPerson: 'Ganesh Ingole' },
    verificationStatus: 'verified',
    userEmail: 'service@butiborihydraulics.demo.local',
    userName: 'Ganesh Ingole',
  },
  {
    key: 'repair_3',
    name: 'Nagpur CNC Diagnostics & Servo Repair (Demo)',
    type: 'repair_shop',
    address: 'Unit 3, Industrial Service Lane, Kalmeshwar Rd, Nagpur 440013',
    location: { type: 'Point', coordinates: [78.9620, 21.1780] },
    contact: { phone: '+91-712-2345303', email: 'service@nagpurcncdiagnostics.demo.local', contactPerson: 'Nikhil Shinde' },
    verificationStatus: 'pending',
    userEmail: 'service@nagpurcncdiagnostics.demo.local',
    userName: 'Nikhil Shinde',
  },
];

// Reusable industrial component templates across all 10 requested industrial domains
const CATALOG_TEMPLATES = [
  // Bearings
  { partName: 'Deep Groove Ball Bearing 6205-2RS1', partNumber: '6205-2RS1', manufacturer: 'SKF', category: 'Bearing', specs: { innerDiameter: '25 mm', outerDiameter: '52 mm', width: '15 mm', sealType: '2RS1' }, price: 850, unit: 'pcs' },
  { partName: 'Deep Groove Ball Bearing 6205-2RSR', partNumber: '6205-2RSR', manufacturer: 'FAG', category: 'Bearing', specs: { innerDiameter: '25 mm', outerDiameter: '52 mm', width: '15 mm', sealType: '2RS', demoCompatibilityEvidence: 'ISO 15 equivalent 6205 double-rubber-sealed bearing (synthetic demo evidence)' }, price: 820, unit: 'pcs' },
  { partName: 'Deep Groove Ball Bearing 6205-2Z', partNumber: '6205-2Z', manufacturer: 'SKF', category: 'Bearing', specs: { innerDiameter: '25 mm', outerDiameter: '52 mm', width: '15 mm', sealType: '2Z' }, price: 790, unit: 'pcs' },
  { partName: 'Deep Groove Ball Bearing 6305-2RS1', partNumber: '6305-2RS1', manufacturer: 'SKF', category: 'Bearing', specs: { innerDiameter: '25 mm', outerDiameter: '62 mm', width: '17 mm', sealType: '2RS1' }, price: 1120, unit: 'pcs' },
  { partName: 'Deep Groove Ball Bearing 6206-2RS1', partNumber: '6206-2RS1', manufacturer: 'NSK', category: 'Bearing', specs: { innerDiameter: '30 mm', outerDiameter: '62 mm', width: '16 mm', sealType: '2RS1' }, price: 980, unit: 'pcs' },
  { partName: 'Angular Contact Spindle Bearing 7206-BECBP', partNumber: '7206-BECBP', manufacturer: 'SKF', category: 'Bearing', specs: { innerDiameter: '30 mm', outerDiameter: '62 mm', width: '16 mm', contactAngle: '40 deg' }, price: 3450, unit: 'pcs' },
  { partName: 'Tapered Roller Bearing 30207-J2/Q', partNumber: '30207-J2/Q', manufacturer: 'SKF', category: 'Bearing', specs: { innerDiameter: '35 mm', outerDiameter: '72 mm', width: '18.25 mm' }, price: 1650, unit: 'pcs' },
  // Motors
  { partName: '3-Phase Induction Motor 5.5kW 1440RPM', partNumber: '1LE7501-1CB23-4AA4', manufacturer: 'Siemens', category: 'Motor', specs: { powerKw: '5.5 kW', voltage: '415 V', rpm: '1440 rpm', frameSize: '132S', mounting: 'B3' }, price: 28500, unit: 'pcs' },
  { partName: '3-Phase Induction Motor 7.5kW IE3', partNumber: 'M2BAX132SMB4', manufacturer: 'ABB', category: 'Motor', specs: { powerKw: '7.5 kW', voltage: '415 V', rpm: '1450 rpm', frameSize: '132M', mounting: 'B3' }, price: 36200, unit: 'pcs' },
  { partName: 'AC Servo Motor 1.5kW 200V', partNumber: 'R88M-K1K530H-S2', manufacturer: 'Omron', category: 'Motor', specs: { powerKw: '1.5 kW', voltage: '200 V', rpm: '3000 rpm' }, price: 42000, unit: 'pcs' },
  // Sensors
  { partName: 'Inductive Proximity Sensor M12 PNP NO', partNumber: 'E2B-M12KS04-WP-B1', manufacturer: 'Omron', category: 'Sensor', specs: { sensingDistanceMm: '4 mm', threadSize: 'M12', outputType: 'PNP NO', voltage: '24V DC' }, price: 1850, unit: 'pcs' },
  { partName: 'Inductive Proximity Sensor M18 PNP NO', partNumber: 'IME18-08BPSZC0S', manufacturer: 'Sick', category: 'Sensor', specs: { sensingDistanceMm: '8 mm', threadSize: 'M18', outputType: 'PNP NO', voltage: '24V DC' }, price: 2400, unit: 'pcs' },
  { partName: 'Photoelectric Retro-Reflective Sensor', partNumber: 'O5P500', manufacturer: 'IFM', category: 'Sensor', specs: { sensingDistanceMm: '4000 mm', outputType: 'PNP', voltage: '24V DC' }, price: 4950, unit: 'pcs' },
  // Hydraulic & Pneumatic Valves
  { partName: 'Hydraulic Directional Control Valve 4/3 Solenoid', partNumber: 'DSG-01-3C4-D24-N1-50', manufacturer: 'Yuken', category: 'Valve', specs: { valveType: 'Hydraulic', portSize: 'NG6', voltage: '24V DC', maxPressureBar: '315 bar' }, price: 11800, unit: 'pcs' },
  { partName: 'Hydraulic Proportional Relief Valve', partNumber: '4WE6D6X/EG24N9K4', manufacturer: 'Bosch Rexroth', category: 'Valve', specs: { valveType: 'Hydraulic', portSize: 'NG6', voltage: '24V DC', maxPressureBar: '350 bar' }, price: 15600, unit: 'pcs' },
  { partName: 'Pneumatic 5/2 Solenoid Valve G1/4', partNumber: 'VUVS-L25-M52-MD-G14-F8', manufacturer: 'Festo', category: 'Valve', specs: { valveType: 'Pneumatic', portSize: 'G1/4', voltage: '24V DC', maxPressureBar: '10 bar' }, price: 4600, unit: 'pcs' },
  { partName: 'Pneumatic 5/2 Pilot Solenoid Valve', partNumber: 'SY5120-5LZD-01', manufacturer: 'SMC', category: 'Valve', specs: { valveType: 'Pneumatic', portSize: '1/8 PT', voltage: '24V DC', maxPressureBar: '7 bar' }, price: 3850, unit: 'pcs' },
  // Industrial Belts
  { partName: 'Heavy Duty V-Belt B62', partNumber: 'B62-HI-POWER-II', manufacturer: 'Gates', category: 'Belt', specs: { profile: 'B', pitchLengthMm: '1615 mm', topWidthMm: '17 mm' }, price: 620, unit: 'pcs' },
  { partName: 'HTD Synchronous Timing Belt 8M-1120-30', partNumber: '1120-8M-30', manufacturer: 'Gates', category: 'Belt', specs: { profile: '8M', pitchLengthMm: '1120 mm', widthMm: '30 mm' }, price: 1950, unit: 'pcs' },
  { partName: 'Wrapped Classical V-Belt SPZ1250', partNumber: 'SPZ1250', manufacturer: 'Fenner', category: 'Belt', specs: { profile: 'SPZ', pitchLengthMm: '1250 mm', topWidthMm: '9.7 mm' }, price: 480, unit: 'pcs' },
  // Relays, Contactors & Switches
  { partName: '3-Pole Power Contactor 32A 24V DC Coil', partNumber: 'LC1D32BD', manufacturer: 'Schneider Electric', category: 'Switch', specs: { componentSubtype: 'Contactor', currentRatingA: '32 A', coilVoltage: '24V DC', poles: '3P' }, price: 3250, unit: 'pcs' },
  { partName: 'Electromechanical Control Relay 4PDT 24V DC', partNumber: 'MY4N-GS-DC24', manufacturer: 'Omron', category: 'Switch', specs: { componentSubtype: 'Relay', currentRatingA: '5 A', coilVoltage: '24V DC', contacts: '4PDT' }, price: 690, unit: 'pcs' },
  { partName: 'Heavy-Duty Plunger Limit Switch', partNumber: 'XCKP2110P16', manufacturer: 'Schneider Electric', category: 'Switch', specs: { componentSubtype: 'Limit Switch', contactConfig: '1NO+1NC', ipRating: 'IP66' }, price: 1450, unit: 'pcs' },
  // Pumps & Electrical Components
  { partName: 'CNC Coolant Centrifugal Pump 0.55kW', partNumber: 'MTH2-4/3-A-W-A-AQQV', manufacturer: 'Grundfos', category: 'Other', specs: { componentSubtype: 'Pump', flowRateLpm: '45 L/min', powerKw: '0.55 kW', voltage: '415 V' }, price: 18900, unit: 'pcs' },
  { partName: '24V DC 10A DIN-Rail SMPS Power Supply', partNumber: 'ABL8RPS24100', manufacturer: 'Schneider Electric', category: 'Other', specs: { componentSubtype: 'Electrical Power Supply', outputVoltage: '24V DC', outputCurrentA: '10 A' }, price: 9400, unit: 'pcs' },
  { partName: 'Variable Frequency Drive 3.7kW 415V', partNumber: 'ATV320U40N4C', manufacturer: 'Schneider Electric', category: 'Other', specs: { componentSubtype: 'Electrical VFD', powerKw: '3.7 kW', voltage: '415 V' }, price: 24500, unit: 'pcs' },
];

export async function seedPhase7Database({ disconnect = false } = {}) {
  process.env.MONGODB_URI = PHASE7_DEMO_DB_URI;
  await connectDatabase(PHASE7_DEMO_DB_URI);

  // Safe repeatable reset restricted strictly to explicitly marked demo records
  await Promise.all([
    Notification.deleteMany({ isDemo: true }),
    LendingAgreement.deleteMany({ isDemo: true }),
    Reservation.deleteMany({ isDemo: true }),
    MatchResult.deleteMany({ isDemo: true }),
    EmergencyRequest.deleteMany({ isDemo: true }),
    InventoryItem.deleteMany({ isDemo: true }),
    User.deleteMany({ isDemo: true }),
    Organization.deleteMany({ isDemo: true }),
  ]);

  const passwordHash = await bcrypt.hash(PHASE7_DEMO_PASSWORD, 10);

  // Platform demo admin
  const adminUser = await User.create({
    name: 'Tether Demo Platform Admin',
    email: 'admin@tether.demo.local',
    passwordHash,
    role: 'admin',
    organizationId: null,
    isDemo: true,
  });

  const orgByKey = {};
  const userByKey = {};

  for (const orgCfg of DEMO_ORGANIZATIONS) {
    const org = await Organization.create({
      name: orgCfg.name,
      type: orgCfg.type,
      address: orgCfg.address,
      location: orgCfg.location,
      contact: orgCfg.contact,
      verificationStatus: orgCfg.verificationStatus,
      isDemo: true,
    });

    const user = await User.create({
      name: orgCfg.userName,
      email: orgCfg.userEmail,
      passwordHash,
      role: 'org_admin',
      organizationId: org._id,
      isDemo: true,
    });

    orgByKey[orgCfg.key] = org;
    userByKey[orgCfg.key] = user;
  }

  // Build ~210 realistic industrial inventory records including all required edge cases
  const inventoryDocs = [];
  const now = Date.now();
  const oldDate = new Date(now - 120 * 24 * 3_600_000); // 120 days ago for outdated inventory

  // 1. Primary Hackathon Demo Scenario Inventory:
  //    Factory B (Nagpur Industrial Automation Pvt Ltd) has EXACTLY 5 available SKF 6205-2RS1 bearings
  inventoryDocs.push({
    organizationId: orgByKey.factory_b._id,
    partName: 'Deep Groove Ball Bearing 6205-2RS1',
    partNumber: '6205-2RS1',
    manufacturer: 'SKF',
    category: 'Bearing',
    description: 'Factory B sealed CNC spindle spare stock (Primary Demo Scenario)',
    specifications: {
      innerDiameter: '25 mm',
      outerDiameter: '52 mm',
      width: '15 mm',
      sealType: '2RS1',
    },
    condition: 'new',
    quantity: 5,
    reservedQuantity: 0,
    unit: 'pcs',
    price: 850,
    estimatedValue: 850,
    availability: true,
    minimumSafetyStock: 2,
    enforceSafetyStockHardLimit: true,
    criticality: 'standard',
    isDemo: true,
  });

  // 2. Compatible alternative with documented demo evidence (Dealer 1 - Hingna)
  inventoryDocs.push({
    organizationId: orgByKey.dealer_1._id,
    partName: 'Deep Groove Ball Bearing 6205-2RSR',
    partNumber: '6205-2RSR',
    manufacturer: 'FAG',
    category: 'Bearing',
    description: 'ISO 15 compatible alternative to SKF 6205-2RS1 with documented demo evidence',
    specifications: {
      innerDiameter: '25 mm',
      outerDiameter: '52 mm',
      width: '15 mm',
      sealType: '2RS',
      demoCompatibilityEvidence: 'Documented ISO 15 dimensional & seal cross-reference (synthetic demo data)',
    },
    condition: 'new',
    quantity: 12,
    reservedQuantity: 0,
    unit: 'pcs',
    price: 820,
    estimatedValue: 820,
    availability: true,
    minimumSafetyStock: 2,
    enforceSafetyStockHardLimit: true,
    criticality: 'standard',
    isDemo: true,
  });

  // 3. Unverified alternative (missing sealType and dimensions - Repair Shop 1)
  inventoryDocs.push({
    organizationId: orgByKey.repair_1._id,
    partName: '6205 Series Replacement Ball Bearing (Unverified Specs)',
    partNumber: '6205-GEN',
    manufacturer: 'Generic',
    category: 'Bearing',
    description: 'Unverified bearing stock lacking full dimensional & seal confirmation',
    specifications: { innerDiameter: '25 mm' },
    condition: 'refurbished',
    quantity: 6,
    reservedQuantity: 0,
    unit: 'pcs',
    price: 600,
    estimatedValue: 600,
    availability: true,
    isDemo: true,
  });

  // 4. Incompatible bearing (wrong seal 2Z & wrong OD 6305 - Factory C)
  inventoryDocs.push({
    organizationId: orgByKey.factory_c._id,
    partName: 'Deep Groove Ball Bearing 6305-2RS1 (Incompatible OD)',
    partNumber: '6305-2RS1',
    manufacturer: 'SKF',
    category: 'Bearing',
    description: '62mm OD bearing — incompatible with 52mm housing',
    specifications: { innerDiameter: '25 mm', outerDiameter: '62 mm', width: '17 mm', sealType: '2RS1' },
    condition: 'new',
    quantity: 8,
    reservedQuantity: 0,
    unit: 'pcs',
    price: 1120,
    estimatedValue: 1120,
    availability: true,
    isDemo: true,
  });

  // 5. Insufficient inventory (only 1 available when 2 needed - Factory F MIHAN)
  inventoryDocs.push({
    organizationId: orgByKey.factory_f._id,
    partName: 'Deep Groove Ball Bearing 6205-2RS1',
    partNumber: '6205-2RS1',
    manufacturer: 'SKF',
    category: 'Bearing',
    description: 'Exact part but insufficient quantity (1 unit only)',
    specifications: { innerDiameter: '25 mm', outerDiameter: '52 mm', width: '15 mm', sealType: '2RS1' },
    condition: 'new',
    quantity: 1,
    reservedQuantity: 0,
    unit: 'pcs',
    price: 900,
    estimatedValue: 900,
    availability: true,
    minimumSafetyStock: 0,
    isDemo: true,
  });

  // 6. Reserved inventory edge case (quantity 4, reservedQuantity 3 -> 1 available - Factory G MIHAN)
  inventoryDocs.push({
    organizationId: orgByKey.factory_g._id,
    partName: 'Deep Groove Ball Bearing 6205-2RS1',
    partNumber: '6205-2RS1',
    manufacturer: 'SKF',
    category: 'Bearing',
    description: 'Partially reserved stock (3 of 4 units reserved)',
    specifications: { innerDiameter: '25 mm', outerDiameter: '52 mm', width: '15 mm', sealType: '2RS1' },
    condition: 'new',
    quantity: 4,
    reservedQuantity: 3,
    unit: 'pcs',
    price: 890,
    estimatedValue: 890,
    availability: true,
    isDemo: true,
  });

  // 7. Low safety stock edge case (quantity 3, minimumSafetyStock 3 -> unsafe to lend - Factory D Butibori)
  inventoryDocs.push({
    organizationId: orgByKey.factory_d._id,
    partName: 'Deep Groove Ball Bearing 6205-2RS1',
    partNumber: '6205-2RS1',
    manufacturer: 'SKF',
    category: 'Bearing',
    description: 'Critical press reserve — lending breaches hard minimum safety stock',
    specifications: { innerDiameter: '25 mm', outerDiameter: '52 mm', width: '15 mm', sealType: '2RS1' },
    condition: 'new',
    quantity: 3,
    reservedQuantity: 0,
    unit: 'pcs',
    price: 860,
    estimatedValue: 860,
    availability: true,
    minimumSafetyStock: 3,
    enforceSafetyStockHardLimit: true,
    criticality: 'critical',
    isDemo: true,
  });

  // 8. Outdated inventory record (120 days stale - Factory E Butibori)
  inventoryDocs.push({
    organizationId: orgByKey.factory_e._id,
    partName: 'Deep Groove Ball Bearing 6205-2RS1',
    partNumber: '6205-2RS1',
    manufacturer: 'SKF',
    category: 'Bearing',
    description: 'Outdated stock record last audited 120 days ago',
    specifications: { innerDiameter: '25 mm', outerDiameter: '52 mm', width: '15 mm', sealType: '2RS1' },
    condition: 'used_good',
    quantity: 6,
    reservedQuantity: 0,
    unit: 'pcs',
    price: 780,
    estimatedValue: 780,
    availability: true,
    createdAt: oldDate,
    updatedAt: oldDate,
    isDemo: true,
  });

  // 9. Populate ~202 additional realistic catalog items across all 18 organizations
  const orgKeys = DEMO_ORGANIZATIONS.map((o) => o.key);
  let itemCounter = 0;
  for (let oIdx = 0; oIdx < orgKeys.length; oIdx += 1) {
    const orgKey = orgKeys[oIdx];
    const org = orgByKey[orgKey];
    const itemsForOrg = org.type === 'dealer' ? 16 : org.type === 'factory' ? 10 : 8;

    for (let i = 0; i < itemsForOrg; i += 1) {
      const tmpl = CATALOG_TEMPLATES[(oIdx * 5 + i) % CATALOG_TEMPLATES.length];
      // Avoid duplicating Factory B's exact SKF 6205-2RS1 primary demo item
      if (orgKey === 'factory_b' && tmpl.partNumber === '6205-2RS1' && tmpl.manufacturer === 'SKF') {
        continue;
      }

      const qty = org.type === 'dealer' ? 8 + ((oIdx + i) % 15) : 2 + ((oIdx + i) % 7);
      const isStale = itemCounter % 19 === 0;
      const isLowSafety = org.type === 'factory' && itemCounter % 11 === 0;
      const condition =
        org.type === 'repair_shop' ? (i % 2 === 0 ? 'refurbished' : 'used_good') : 'new';

      inventoryDocs.push({
        organizationId: org._id,
        partName: tmpl.partName,
        partNumber: tmpl.partNumber,
        manufacturer: tmpl.manufacturer,
        category: tmpl.category,
        description: `${tmpl.partName} stocked at ${org.name}`,
        specifications: { ...tmpl.specs },
        condition,
        quantity: qty,
        reservedQuantity: 0,
        unit: tmpl.unit,
        price: Math.round(tmpl.price * (0.95 + ((oIdx + i) % 10) * 0.015)),
        estimatedValue: tmpl.price,
        availability: itemCounter % 23 !== 0,
        minimumSafetyStock: isLowSafety ? Math.max(1, qty - 1) : org.type === 'factory' ? 1 : 0,
        enforceSafetyStockHardLimit: true,
        criticality: isLowSafety ? 'high' : 'standard',
        ...(isStale ? { createdAt: oldDate, updatedAt: oldDate } : {}),
        isDemo: true,
      });
      itemCounter += 1;
    }
  }

  const insertedInventory = await InventoryItem.insertMany(inventoryDocs);

  // 10. Seed historical completed lending agreements for Factory A (reliable borrower history)
  //     while leaving Factory H (Kalmeshwar Precision Foundry) with 0 agreements (insufficient history)
  const sampleInv = insertedInventory[0];
  const historicalAgreements = [];
  for (let h = 1; h <= 3; h += 1) {
    const completedAt = new Date(now - h * 15 * 24 * 3_600_000);
    const deadline = new Date(completedAt.getTime() + 48 * 3_600_000);
    historicalAgreements.push({
      agreementCode: generateAgreementCode(completedAt),
      agreementVersion: 1,
      emergencyRequestId: new mongoose.Types.ObjectId(),
      reservationId: new mongoose.Types.ObjectId(),
      matchResultId: new mongoose.Types.ObjectId(),
      inventoryItemId: sampleInv._id,
      lenderOrganizationId: orgByKey.factory_c._id,
      borrowerOrganizationId: orgByKey.factory_a._id,
      createdBy: userByKey.factory_a._id,
      componentName: 'Deep Groove Ball Bearing 6205-2RS1',
      manufacturer: 'SKF',
      partNumber: '6205-2RS1',
      category: 'Bearing',
      quantity: 2,
      unit: 'pcs',
      estimatedReplacementValue: 1700,
      currency: 'INR',
      replacementDeadline: deadline,
      status: 'completed',
      totalReplacementAcceptedQuantity: 2,
      completedAt,
      completedOnTime: true,
      delayHours: 0,
      isDemo: true,
    });
  }
  await LendingAgreement.insertMany(historicalAgreements);

  const summary = {
    database: PHASE7_DEMO_DB_URI,
    organizations: {
      total: DEMO_ORGANIZATIONS.length,
      factories: DEMO_ORGANIZATIONS.filter((o) => o.type === 'factory').length,
      dealers: DEMO_ORGANIZATIONS.filter((o) => o.type === 'dealer').length,
      repairShops: DEMO_ORGANIZATIONS.filter((o) => o.type === 'repair_shop').length,
    },
    users: DEMO_ORGANIZATIONS.length + 1,
    inventoryRecords: insertedInventory.length,
    historicalReliableAgreementsForFactoryA: historicalAgreements.length,
    primaryScenarioStock: {
      organization: orgByKey.factory_b.name,
      partNumber: '6205-2RS1',
      manufacturer: 'SKF',
      quantity: 5,
      reservedQuantity: 0,
      availableQuantity: 5,
    },
    adminEmail: adminUser.email,
    factoryAEmail: 'factorya@vidarbhacnc.demo.local',
    factoryBEmail: 'factoryb@nagpurauto.demo.local',
    newBorrowerEmail: 'ops@kalmeshwarfoundry.demo.local',
  };

  if (disconnect) {
    await disconnectDatabase();
  }

  return summary;
}

const isDirectRun =
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());

if (isDirectRun) {
  seedPhase7Database({ disconnect: true })
    .then((summary) => {
      console.log('Phase 7 isolated demo dataset seeded successfully:');
      console.log(JSON.stringify(summary, null, 2));
      process.exit(0);
    })
    .catch((err) => {
      console.error('Phase 7 seed failed:', err);
      process.exit(1);
    });
}
