import bcrypt from 'bcryptjs';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { InventoryItem } from '../models/InventoryItem.js';
import { Organization } from '../models/Organization.js';
import { User } from '../models/User.js';

const DEMO_PASSWORD = 'Password123!';

const DEMO_ORGANIZATIONS = [
  {
    key: 'vidarbha_cnc',
    name: 'Vidarbha Precision CNC Works',
    type: 'factory',
    address: 'Plot F-14, Hingna MIDC, Nagpur, Maharashtra 440016',
    location: { type: 'Point', coordinates: [78.9902, 21.0955] },
    contact: {
      phone: '+91-712-2345101',
      email: 'maintenance@vidarbhacnc.local',
      contactPerson: 'Ananya Deshmukh',
    },
    verificationStatus: 'verified',
  },
  {
    key: 'nagpur_auto',
    name: 'Nagpur Industrial Automation Pvt Ltd',
    type: 'factory',
    address: 'Plot C-22, Hingna MIDC, Nagpur, Maharashtra 440016',
    location: { type: 'Point', coordinates: [78.9975, 21.0992] },
    contact: {
      phone: '+91-712-2345202',
      email: 'ops@nagpurauto.local',
      contactPerson: 'Rohan Kulkarni',
    },
    verificationStatus: 'verified',
  },
  {
    key: 'central_bearings',
    name: 'Central India Bearings & Spares',
    type: 'dealer',
    address: 'Shop 7, MIDC Main Road, Hingna, Nagpur, Maharashtra 440016',
    location: { type: 'Point', coordinates: [78.9854, 21.0918] },
    contact: {
      phone: '+91-712-2345303',
      email: 'sales@centralbearings.local',
      contactPerson: 'Vikram Joshi',
    },
    verificationStatus: 'verified',
  },
  {
    key: 'hingna_depot',
    name: 'Hingna Logistics & MRO Depot',
    type: 'warehouse',
    address: 'Plot W-08, Hingna MIDC Phase II, Nagpur, Maharashtra 440016',
    location: { type: 'Point', coordinates: [79.0031, 21.0884] },
    contact: {
      phone: '+91-712-2345404',
      email: 'dispatch@hingnadepot.local',
      contactPerson: 'Meera Patil',
    },
    verificationStatus: 'verified',
  },
  {
    key: 'deccan_spindle',
    name: 'Deccan Spindle & Motor Rebuilders',
    type: 'repair_shop',
    address: 'Gala 12, Sector B, Hingna MIDC, Nagpur, Maharashtra 440016',
    location: { type: 'Point', coordinates: [78.9940, 21.0860] },
    contact: {
      phone: '+91-712-2345505',
      email: 'service@deccanspindle.local',
      contactPerson: 'Suresh Tiwari',
    },
    verificationStatus: 'pending',
  },
];

async function seed() {
  try {
    await connectDatabase();

    // Reset only demo records so real user data is preserved
    await InventoryItem.deleteMany({ isDemo: true });
    await User.deleteMany({ isDemo: true });
    await Organization.deleteMany({ isDemo: true });

    const orgMap = {};
    for (const orgData of DEMO_ORGANIZATIONS) {
      const { key, ...fields } = orgData;
      const created = await Organization.create({
        ...fields,
        isDemo: true,
      });
      orgMap[key] = created._id;
    }

    const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

    const demoUsers = [
      {
        name: 'Tether Platform Admin',
        email: 'admin@tether.local',
        passwordHash,
        role: 'admin',
        organizationId: null,
        isDemo: true,
      },
      {
        name: 'Ananya Deshmukh',
        email: 'ananya@vidarbhacnc.local',
        passwordHash,
        role: 'org_admin',
        organizationId: orgMap.vidarbha_cnc,
        isDemo: true,
      },
      {
        name: 'Rohan Kulkarni',
        email: 'rohan@nagpurauto.local',
        passwordHash,
        role: 'org_admin',
        organizationId: orgMap.nagpur_auto,
        isDemo: true,
      },
      {
        name: 'Vikram Joshi',
        email: 'vikram@centralbearings.local',
        passwordHash,
        role: 'org_admin',
        organizationId: orgMap.central_bearings,
        isDemo: true,
      },
      {
        name: 'Meera Patil',
        email: 'meera@hingnadepot.local',
        passwordHash,
        role: 'member',
        organizationId: orgMap.hingna_depot,
        isDemo: true,
      },
    ];

    await User.insertMany(demoUsers);

    const demoInventory = [
      // Bearings
      {
        organizationId: orgMap.nagpur_auto,
        partName: 'SKF 6207-2RS Deep Groove Ball Bearing',
        partNumber: '6207-2RS1',
        manufacturer: 'SKF',
        category: 'Bearing',
        description: 'Sealed deep groove ball bearing suitable for CNC spindle and motor shafts.',
        specifications: { inner_diameter: '35mm', outer_diameter: '72mm', width: '17mm', seal: '2RS' },
        condition: 'new',
        quantity: 6,
        reservedQuantity: 0,
        unit: 'pcs',
        price: 1450,
        estimatedValue: 1450,
        availability: true,
        isDemo: true,
      },
      {
        organizationId: orgMap.central_bearings,
        partName: 'FAG 7206-B-TVP Angular Contact Spindle Bearing',
        partNumber: '7206-B-TVP',
        manufacturer: 'FAG',
        category: 'Bearing',
        description: 'High-precision angular contact ball bearing for CNC machine spindles.',
        specifications: { inner_diameter: '30mm', outer_diameter: '62mm', width: '16mm', contact_angle: '40deg' },
        condition: 'new',
        quantity: 12,
        reservedQuantity: 0,
        unit: 'pcs',
        price: 2800,
        estimatedValue: 2800,
        availability: true,
        isDemo: true,
      },
      // Industrial motors
      {
        organizationId: orgMap.hingna_depot,
        partName: 'Siemens 1LE1 5.5 kW 3-Phase Induction Motor',
        partNumber: '1LE1001-1CB23-4AA4',
        manufacturer: 'Siemens',
        category: 'Motor',
        description: 'IE2 4-pole foot-mounted 3-phase squirrel-cage induction motor.',
        specifications: { power_kw: 5.5, rpm: 1440, voltage: '415V', frame: '132S', mounting: 'B3' },
        condition: 'new',
        quantity: 2,
        reservedQuantity: 0,
        unit: 'units',
        price: 34500,
        estimatedValue: 34500,
        availability: true,
        isDemo: true,
      },
      {
        organizationId: orgMap.deccan_spindle,
        partName: 'ABB M2BAX 3.7 kW Refurbished Induction Motor',
        partNumber: '3GBA112320-ADD',
        manufacturer: 'ABB',
        category: 'Motor',
        description: 'Rewound and dynamically balanced 3.7 kW industrial motor.',
        specifications: { power_kw: 3.7, rpm: 1440, voltage: '415V', frame: '112M' },
        condition: 'refurbished',
        quantity: 1,
        reservedQuantity: 0,
        unit: 'units',
        price: 18500,
        estimatedValue: 18500,
        availability: true,
        isDemo: true,
      },
      // Sensors
      {
        organizationId: orgMap.nagpur_auto,
        partName: 'Omron M18 Inductive Proximity Sensor',
        partNumber: 'E2B-M18KN16-WP-B1',
        manufacturer: 'Omron',
        category: 'Sensor',
        description: 'PNP NO unshielded M18 inductive proximity sensor, 16mm sensing distance.',
        specifications: { thread: 'M18', sensing_distance: '16mm', output: 'PNP NO', voltage: '10-30VDC' },
        condition: 'new',
        quantity: 15,
        reservedQuantity: 0,
        unit: 'pcs',
        price: 1150,
        estimatedValue: 1150,
        availability: true,
        isDemo: true,
      },
      {
        organizationId: orgMap.central_bearings,
        partName: 'Sick Photoelectric Retro-Reflective Sensor',
        partNumber: 'WL12G-3B2531',
        manufacturer: 'Sick',
        category: 'Sensor',
        description: 'Industrial photoelectric sensor for conveyor and packaging lines.',
        specifications: { range: '0-4m', output: 'PNP/NPN', protection: 'IP67' },
        condition: 'new',
        quantity: 8,
        reservedQuantity: 0,
        unit: 'pcs',
        price: 4200,
        estimatedValue: 4200,
        availability: true,
        isDemo: true,
      },
      // Belts
      {
        organizationId: orgMap.hingna_depot,
        partName: 'Gates Hi-Power II B68 Classical V-Belt',
        partNumber: 'B68',
        manufacturer: 'Gates',
        category: 'Belt',
        description: 'Oil and heat resistant classical V-belt for heavy-duty industrial drives.',
        specifications: { profile: 'B', top_width: '17mm', pitch_length: '1770mm' },
        condition: 'new',
        quantity: 25,
        reservedQuantity: 0,
        unit: 'pcs',
        price: 620,
        estimatedValue: 620,
        availability: true,
        isDemo: true,
      },
      {
        organizationId: orgMap.vidarbha_cnc,
        partName: 'Fenner HTD 8M-1120-30 Timing Belt',
        partNumber: 'HTD-1120-8M-30',
        manufacturer: 'Fenner',
        category: 'Belt',
        description: 'High-torque synchronous timing belt for CNC axis drive.',
        specifications: { pitch: '8mm', length: '1120mm', width: '30mm', teeth: 140 },
        condition: 'new',
        quantity: 4,
        reservedQuantity: 0,
        unit: 'pcs',
        price: 1950,
        estimatedValue: 1950,
        availability: true,
        isDemo: true,
      },
      // Valves
      {
        organizationId: orgMap.central_bearings,
        partName: 'Festo 5/2-Way Pneumatic Solenoid Valve',
        partNumber: 'VUVG-L14-M52-AT-G18-1P3',
        manufacturer: 'Festo',
        category: 'Valve',
        description: 'Compact 24V DC 5/2-way monostable solenoid valve, G1/8 port.',
        specifications: { port_size: 'G1/8', function: '5/2 monostable', coil_voltage: '24VDC' },
        condition: 'new',
        quantity: 9,
        reservedQuantity: 0,
        unit: 'pcs',
        price: 3600,
        estimatedValue: 3600,
        availability: true,
        isDemo: true,
      },
      {
        organizationId: orgMap.hingna_depot,
        partName: 'Yuken DSG-01 Hydraulic Directional Control Valve',
        partNumber: 'DSG-01-3C2-D24-N1-50',
        manufacturer: 'Yuken',
        category: 'Valve',
        description: 'Solenoid-operated directional control valve for hydraulic power packs.',
        specifications: { size: 'NG6 / CETOP 3', max_pressure_bar: 315, voltage: '24VDC' },
        condition: 'new',
        quantity: 3,
        reservedQuantity: 0,
        unit: 'pcs',
        price: 7800,
        estimatedValue: 7800,
        availability: true,
        isDemo: true,
      },
      // Industrial switches
      {
        organizationId: orgMap.vidarbha_cnc,
        partName: 'Schneider Telemecanique Roller Lever Limit Switch',
        partNumber: 'XCKP2118P16',
        manufacturer: 'Schneider Electric',
        category: 'Switch',
        description: 'Compact thermoplastic limit switch with 1NO+1NC snap action contacts.',
        specifications: { contacts: '1NO + 1NC', actuator: 'Roller lever', protection: 'IP66' },
        condition: 'new',
        quantity: 10,
        reservedQuantity: 0,
        unit: 'pcs',
        price: 980,
        estimatedValue: 980,
        availability: true,
        isDemo: true,
      },
      {
        organizationId: orgMap.nagpur_auto,
        partName: 'Eaton M22 Emergency Stop Pushbutton Switch',
        partNumber: 'M22-PV/KC11/IY',
        manufacturer: 'Eaton',
        category: 'Switch',
        description: 'Enclosed 22mm mushroom-head emergency stop switch with twist release.',
        specifications: { mounting_hole: '22mm', contacts: '1NO + 1NC', release: 'Twist' },
        condition: 'new',
        quantity: 7,
        reservedQuantity: 0,
        unit: 'pcs',
        price: 1650,
        estimatedValue: 1650,
        availability: true,
        isDemo: true,
      },
    ];

    await InventoryItem.insertMany(demoInventory);

    console.log(
      `Seeded ${Object.keys(orgMap).length} demo organizations, ${demoUsers.length} demo users, and ${demoInventory.length} demo inventory items.`
    );
  } catch (error) {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  } finally {
    await disconnectDatabase();
  }
}

seed();
