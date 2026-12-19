import { GENERATED_ASSETS } from '../constants/statuses';
import { getDemoPersona, type DemoPersonaKey } from '../api/client';

/**
 * Centralized Demonstration Fixture Adapter.
 *
 * Strictly isolated from connected backend mode. Never mutates a real database.
 * Uses Hingna MIDC, Nagpur industrial corridor demonstration geography.
 */

const now = Date.now();
const minsAgo = (m: number) => new Date(now - m * 60000).toISOString();
const hoursAgo = (h: number) => new Date(now - h * 3600000).toISOString();
const daysFromNow = (d: number) => new Date(now + d * 86400000).toISOString();

export interface DemoStore {
  organizations: any[];
  users: Record<DemoPersonaKey, any>;
  emergencyRequests: any[];
  matchesByRequest: Record<string, any[]>;
  inventory: any[];
  reservations: any[];
  lendingAgreements: any[];
  notifications: any[];
  csvPreviews: Record<string, any>;
}

function createInitialDemoStore(): DemoStore {
  const organizations = [
    {
      _id: 'org-factory-nagpur-01',
      name: 'Vidarbha Precision Forgings Pvt. Ltd.',
      type: 'factory',
      organizationType: 'factory',
      verificationStatus: 'verified',
      address: 'Plot E-42, Hingna MIDC Industrial Area, Nagpur, Maharashtra 440016',
      contactPerson: 'Rajesh Deshmukh',
      contactEmail: 'maintenance@vidarbhaforgings.demo',
      contactPhone: '+91 7104 234 810',
      location: { type: 'Point', coordinates: [78.9835, 21.1155] },
      createdAt: hoursAgo(720),
    },
    {
      _id: 'org-supplier-nagpur-02',
      name: 'Deccan Drive & Bearing Systems',
      type: 'supplier',
      organizationType: 'supplier',
      verificationStatus: 'verified',
      address: 'Plot C-18, Hingna MIDC Phase II, Nagpur, Maharashtra 440016',
      contactPerson: 'Ananya Kulkarni',
      contactEmail: 'dispatch@deccandrives.demo',
      contactPhone: '+91 7104 238 440',
      location: { type: 'Point', coordinates: [79.0012, 21.1248] },
      createdAt: hoursAgo(900),
    },
    {
      _id: 'org-warehouse-butibori-03',
      name: 'Central India Industrial Spares Hub',
      type: 'warehouse',
      organizationType: 'warehouse',
      verificationStatus: 'verified',
      address: 'Sector B-07, Butibori MIDC Corridor, Nagpur, Maharashtra 441122',
      contactPerson: 'Vikram Joshi',
      contactEmail: 'hub@ciispares.demo',
      contactPhone: '+91 7103 262 119',
      location: { type: 'Point', coordinates: [78.9524, 21.0894] },
      createdAt: hoursAgo(1100),
    },
    {
      _id: 'org-factory-kalmeshwar-04',
      name: 'Sahyadri Hydraulic Components',
      type: 'supplier',
      organizationType: 'supplier',
      verificationStatus: 'pending',
      address: 'Plot A-11, Wadi Link Industrial Estate, Nagpur, Maharashtra 440023',
      contactPerson: 'Meera Patil',
      contactEmail: 'ops@sahyadrihydraulics.demo',
      contactPhone: '+91 712 254 9021',
      location: { type: 'Point', coordinates: [79.0185, 21.1421] },
      createdAt: hoursAgo(96),
    },
  ];

  const users: Record<DemoPersonaKey, any> = {
    factory: {
      _id: 'usr-demo-factory',
      name: 'Rajesh Deshmukh',
      email: 'rajesh@vidarbhaforgings.demo',
      role: 'organization_member',
      organizationId: organizations[0]._id,
      organization: organizations[0],
    },
    supplier: {
      _id: 'usr-demo-supplier',
      name: 'Ananya Kulkarni',
      email: 'ananya@deccandrives.demo',
      role: 'organization_member',
      organizationId: organizations[1]._id,
      organization: organizations[1],
    },
    admin: {
      _id: 'usr-demo-admin',
      name: 'Siddharth Rao',
      email: 'admin@tether.demo',
      role: 'admin',
      organizationId: organizations[0]._id,
      organization: organizations[0],
    },
  };

  const emergencyRequests = [
    {
      _id: 'er-8402',
      requestNumber: 'ER-2026-8402',
      organizationId: organizations[0]._id,
      organizationName: organizations[0].name,
      organizationLocation: organizations[0].location,
      componentName: 'Deep-Groove Flanged Spindle Bearing Assembly',
      partNumber: 'SKF-6314-2Z/C3',
      category: 'Bearings & Power Transmission',
      machineryDetails: 'CNC Horizontal Forging Press #04 · Main Spindle Housing',
      description:
        'Outer race thermal seizure during continuous high-load stamping cycle. Line halted pending exact-fit C3 clearance replacement.',
      urgency: 'critical',
      quantity: 2,
      status: 'matched',
      technicalSpecifications: {
        boreDiameter: '70 mm',
        outerDiameter: '150 mm',
        width: '35 mm',
        clearance: 'C3 Radial',
        toleranceClass: 'ISO 492 P5',
        sealType: 'Double Shielded 2Z',
      },
      images: [
        {
          id: 'img-8402-1',
          url: GENERATED_ASSETS.inspectionBearing,
          purpose: 'failed_component',
          filename: 'spindle-bearing-housing-closeup.jpg',
        },
      ],
      aiIdentification: {
        status: 'completed',
        source: 'tether-vision-demo-fixture',
        fallbackUsed: false,
        candidates: [
          {
            componentName: 'Deep-Groove Ball Bearing 6314-2Z/C3',
            partNumber: '6314-2Z/C3',
            category: 'Bearings & Power Transmission',
            confidence: 0.94,
            extractedSpecs: {
              boreDiameter: '70 mm',
              outerDiameter: '150 mm',
              width: '35 mm',
              clearance: 'C3',
            },
          },
          {
            componentName: 'Cylindrical Roller Bearing NU 314 ECP/C3',
            partNumber: 'NU-314-ECP/C3',
            category: 'Bearings & Power Transmission',
            confidence: 0.71,
            extractedSpecs: {
              boreDiameter: '70 mm',
              outerDiameter: '150 mm',
              width: '35 mm',
              clearance: 'C3',
            },
          },
        ],
        clarificationQuestions: [
          {
            id: 'q-clearance',
            question: 'Does the spindle housing operate above 110 °C requiring C3 internal radial clearance?',
            answered: true,
            answer: 'Yes — operating thermal range is 115–130 °C under forging load.',
          },
          {
            id: 'q-seal',
            question: 'Are non-contact metal shields (2Z) required over rubber contact seals (2RS1)?',
            answered: true,
            answer: 'Metal 2Z shields preferred for higher RPM thermal stability.',
          },
        ],
      },
      confirmedSpecs: {
        componentName: 'Deep-Groove Ball Bearing 6314-2Z/C3',
        partNumber: '6314-2Z/C3',
        boreDiameter: '70 mm',
        outerDiameter: '150 mm',
        width: '35 mm',
        clearance: 'C3',
      },
      timeline: [
        {
          id: 'tl-1',
          event: 'Emergency Request Created',
          detail: 'Line stoppage logged for Forging Press #04 (2 units required).',
          actor: 'Rajesh Deshmukh',
          timestamp: minsAgo(52),
        },
        {
          id: 'tl-2',
          event: 'AI Component Identification Completed',
          detail: 'Candidate 6314-2Z/C3 extracted from uploaded housing inspection photo.',
          actor: 'Tether Vision Service',
          timestamp: minsAgo(48),
        },
        {
          id: 'tl-3',
          event: 'Engineering Specifications Confirmed',
          detail: 'Clarification responses verified and locked for supplier matching.',
          actor: 'Rajesh Deshmukh',
          timestamp: minsAgo(36),
        },
        {
          id: 'tl-4',
          event: 'Regional Supplier Matches Generated',
          detail: '3 compatible facilities discovered in Hingna & Butibori MIDC corridor.',
          actor: 'Matching Engine',
          timestamp: minsAgo(31),
        },
      ],
      createdAt: minsAgo(52),
      updatedAt: minsAgo(31),
    },
    {
      _id: 'er-8399',
      requestNumber: 'ER-2026-8399',
      organizationId: organizations[0]._id,
      organizationName: organizations[0].name,
      organizationLocation: organizations[0].location,
      componentName: 'Proportional Hydraulic Valve Manifold Block',
      partNumber: 'HYD-4WE6-D62',
      category: 'Hydraulics & Fluid Control',
      machineryDetails: 'Extrusion Press Line B2 · Main Pressure Manifold',
      description:
        'Internal spool scoring causing pressure drop below 240 bar. Requires visual confirmation and nearby compatible manifold block.',
      urgency: 'high',
      quantity: 1,
      status: 'needs_clarification',
      technicalSpecifications: {
        portStandard: 'CETOP 3 / NG6',
        maxPressure: '315 bar',
        coilVoltage: '24V DC',
      },
      images: [
        {
          id: 'img-8399-1',
          url: GENERATED_ASSETS.inventoryHydraulic,
          purpose: 'nameplate_and_ports',
          filename: 'hydraulic-manifold-ports.jpg',
        },
      ],
      aiIdentification: {
        status: 'needs_clarification',
        source: 'tether-vision-demo-fixture',
        fallbackUsed: false,
        candidates: [
          {
            componentName: 'CETOP 3 Directional Control Manifold Block',
            partNumber: 'HYD-4WE6-D62',
            category: 'Hydraulics & Fluid Control',
            confidence: 0.82,
            extractedSpecs: {
              portStandard: 'NG6 / CETOP 3',
              maxPressure: '315 bar',
              mounting: '4-Bolt ISO 4401',
            },
          },
        ],
        clarificationQuestions: [
          {
            id: 'q-volt',
            question: 'Confirm solenoid coil voltage (24V DC vs 230V AC) and DIN connector type.',
            answered: false,
            answer: '',
          },
          {
            id: 'q-seal-mat',
            question: 'Are FKM (Viton) seals required for synthetic phosphate-ester hydraulic fluid?',
            answered: false,
            answer: '',
          },
        ],
      },
      timeline: [
        {
          id: 'tl-99-1',
          event: 'Emergency Request Created',
          detail: 'Degraded pressure fault reported on Extrusion Line B2.',
          actor: 'Rajesh Deshmukh',
          timestamp: hoursAgo(2),
        },
        {
          id: 'tl-99-2',
          event: 'Clarification Questions Generated',
          detail: 'Awaiting engineer confirmation on solenoid voltage and seal elastomer.',
          actor: 'Tether Vision Service',
          timestamp: minsAgo(95),
        },
      ],
      createdAt: hoursAgo(2),
      updatedAt: minsAgo(95),
    },
    {
      _id: 'er-8384',
      requestNumber: 'ER-2026-8384',
      organizationId: organizations[0]._id,
      organizationName: organizations[0].name,
      organizationLocation: organizations[0].location,
      componentName: 'Inline Helical Gearhead Drive Unit',
      partNumber: 'SEW-R47-10.2',
      category: 'Gearboxes & Drives',
      machineryDetails: 'Conveyor Transfer Bay 01 · Drive Motor Output',
      description: 'Output shaft keyway sheared. Replaced via mutual-aid emergency lending.',
      urgency: 'critical',
      quantity: 1,
      status: 'restored',
      technicalSpecifications: {
        ratio: '10.2:1',
        outputShaft: '35 mm Keyed',
        mounting: 'Foot Mounted B3',
      },
      images: [
        {
          id: 'img-8384-1',
          url: GENERATED_ASSETS.inventoryGearbox,
          purpose: 'failed_component',
          filename: 'helical-gearhead-unit.jpg',
        },
      ],
      timeline: [
        {
          id: 'tl-84-1',
          event: 'Emergency Request Created',
          detail: 'Conveyor Transfer Bay 01 halted.',
          actor: 'Rajesh Deshmukh',
          timestamp: hoursAgo(18),
        },
        {
          id: 'tl-84-2',
          event: 'Lending Agreement Fulfilled',
          detail: 'Replacement gearhead delivered by Deccan Drive & Bearing Systems.',
          actor: 'Ananya Kulkarni',
          timestamp: hoursAgo(15),
        },
        {
          id: 'tl-84-3',
          event: 'Production Restored',
          detail: 'Alignment verified and Conveyor Transfer Bay 01 returned to service.',
          actor: 'Rajesh Deshmukh',
          timestamp: hoursAgo(14),
        },
      ],
      createdAt: hoursAgo(18),
      updatedAt: hoursAgo(14),
    },
  ];

  const inventory = [
    {
      _id: 'inv-101',
      organizationId: organizations[1]._id,
      organizationName: organizations[1].name,
      sku: 'SKF-6314-2Z-C3',
      partNumber: '6314-2Z/C3',
      name: 'Deep-Groove Spindle Bearing 6314-2Z/C3',
      category: 'Bearings & Power Transmission',
      quantityAvailable: 6,
      minimumSafetyStock: 2,
      lendableQuantity: 4,
      status: 'available',
      unitLocation: 'Aisle B · Rack 04 · Bin 12',
      imageUrl: GENERATED_ASSETS.inspectionBearing,
      imageIsIllustrative: true,
      technicalSpecifications: {
        boreDiameter: '70 mm',
        outerDiameter: '150 mm',
        width: '35 mm',
        clearance: 'C3',
        standard: 'ISO 492 P5',
      },
      updatedAt: hoursAgo(3),
    },
    {
      _id: 'inv-102',
      organizationId: organizations[2]._id,
      organizationName: organizations[2].name,
      sku: 'FAG-6314-2ZR-C3',
      partNumber: '6314-2ZR/C3',
      name: 'Precision Deep-Groove Bearing 6314-2ZR/C3 (Equivalent)',
      category: 'Bearings & Power Transmission',
      quantityAvailable: 9,
      minimumSafetyStock: 3,
      lendableQuantity: 6,
      status: 'available',
      unitLocation: 'Zone 2 · Bay 09',
      imageUrl: GENERATED_ASSETS.inspectionBearing,
      imageIsIllustrative: true,
      technicalSpecifications: {
        boreDiameter: '70 mm',
        outerDiameter: '150 mm',
        width: '35 mm',
        clearance: 'C3',
        standard: 'DIN 625-1',
      },
      updatedAt: hoursAgo(5),
    },
    {
      _id: 'inv-103',
      organizationId: organizations[1]._id,
      organizationName: organizations[1].name,
      sku: 'SEW-R47-102',
      partNumber: 'SEW-R47-10.2',
      name: 'Inline Helical Gearhead Drive Unit (10.2:1)',
      category: 'Gearboxes & Drives',
      quantityAvailable: 3,
      minimumSafetyStock: 1,
      lendableQuantity: 2,
      status: 'available',
      unitLocation: 'Heavy Bay 01 · Pallet 06',
      imageUrl: GENERATED_ASSETS.inventoryGearbox,
      imageIsIllustrative: true,
      technicalSpecifications: {
        ratio: '10.2:1',
        outputShaft: '35 mm',
        torqueRating: '420 Nm',
      },
      updatedAt: hoursAgo(8),
    },
    {
      _id: 'inv-104',
      organizationId: organizations[2]._id,
      organizationName: organizations[2].name,
      sku: 'HYD-4WE6-D62-24V',
      partNumber: 'HYD-4WE6-D62',
      name: 'CETOP 3 Hydraulic Valve Manifold Block (24V DC)',
      category: 'Hydraulics & Fluid Control',
      quantityAvailable: 2,
      minimumSafetyStock: 1,
      lendableQuantity: 1,
      status: 'low_stock',
      unitLocation: 'Clean Shelf C-02',
      imageUrl: GENERATED_ASSETS.inventoryHydraulic,
      imageIsIllustrative: true,
      technicalSpecifications: {
        portStandard: 'NG6 / CETOP 3',
        maxPressure: '315 bar',
        coilVoltage: '24V DC',
      },
      updatedAt: hoursAgo(12),
    },
  ];

  const matchesByRequest: Record<string, any[]> = {
    'er-8402': [
      {
        _id: 'match-8402-1',
        emergencyRequestId: 'er-8402',
        inventoryItemId: inventory[0]._id,
        supplierOrganizationId: organizations[1]._id,
        supplierName: organizations[1].name,
        supplierType: organizations[1].type,
        verificationStatus: organizations[1].verificationStatus,
        address: organizations[1].address,
        location: organizations[1].location,
        partNumber: inventory[0].partNumber,
        componentName: inventory[0].name,
        distanceKm: 2.3,
        matchRank: 1,
        compatibilityScore: 98,
        availabilityStatus: 'verified_in_stock',
        quantityAvailable: inventory[0].quantityAvailable,
        lendableQuantity: inventory[0].lendableQuantity,
        riskLevel: 'low',
        matchExplanation:
          'Exact ISO 6314-2Z/C3 match · Verified Hingna MIDC Phase II partner · Safe surplus above minimum buffer.',
        compatibleSpecs: [
          { field: 'Bore Diameter', requested: '70 mm', matched: '70 mm', exact: true },
          { field: 'Outer Diameter', requested: '150 mm', matched: '150 mm', exact: true },
          { field: 'Width', requested: '35 mm', matched: '35 mm', exact: true },
          { field: 'Clearance', requested: 'C3 Radial', matched: 'C3 Radial', exact: true },
        ],
      },
      {
        _id: 'match-8402-2',
        emergencyRequestId: 'er-8402',
        inventoryItemId: inventory[1]._id,
        supplierOrganizationId: organizations[2]._id,
        supplierName: organizations[2].name,
        supplierType: organizations[2].type,
        verificationStatus: organizations[2].verificationStatus,
        address: organizations[2].address,
        location: organizations[2].location,
        partNumber: inventory[1].partNumber,
        componentName: inventory[1].name,
        distanceKm: 4.6,
        matchRank: 2,
        compatibilityScore: 95,
        availabilityStatus: 'verified_in_stock',
        quantityAvailable: inventory[1].quantityAvailable,
        lendableQuantity: inventory[1].lendableQuantity,
        riskLevel: 'low',
        matchExplanation:
          'DIN 625-1 drop-in equivalent (FAG 6314-2ZR/C3) · Regional Butibori hub with 6 lendable units.',
        compatibleSpecs: [
          { field: 'Bore Diameter', requested: '70 mm', matched: '70 mm', exact: true },
          { field: 'Outer Diameter', requested: '150 mm', matched: '150 mm', exact: true },
          { field: 'Width', requested: '35 mm', matched: '35 mm', exact: true },
          { field: 'Shielding', requested: '2Z Metal', matched: '2ZR Metal', exact: true },
        ],
      },
      {
        _id: 'match-8402-3',
        emergencyRequestId: 'er-8402',
        inventoryItemId: inventory[3]._id,
        supplierOrganizationId: organizations[3]._id,
        supplierName: organizations[3].name,
        supplierType: organizations[3].type,
        verificationStatus: organizations[3].verificationStatus,
        address: organizations[3].address,
        location: organizations[3].location,
        partNumber: '6314-2RS1/C3',
        componentName: 'Sealed Deep-Groove Bearing 6314-2RS1/C3 (Alternate Seal)',
        distanceKm: 4.9,
        matchRank: 3,
        compatibilityScore: 84,
        availabilityStatus: 'requires_confirmation',
        quantityAvailable: 2,
        lendableQuantity: 1,
        riskLevel: 'medium',
        matchExplanation:
          'Dimensional match with rubber contact seal (lower max RPM than 2Z) · Organization verification pending.',
        compatibleSpecs: [
          { field: 'Bore Diameter', requested: '70 mm', matched: '70 mm', exact: true },
          { field: 'Outer Diameter', requested: '150 mm', matched: '150 mm', exact: true },
          { field: 'Seal Type', requested: '2Z Shield', matched: '2RS1 Rubber', exact: false },
        ],
      },
    ],
  };

  const reservations = [
    {
      _id: 'res-4109',
      reservationNumber: 'RES-2026-4109',
      emergencyRequestId: 'er-8402',
      emergencyRequestNumber: 'ER-2026-8402',
      inventoryItemId: inventory[0]._id,
      componentName: inventory[0].name,
      partNumber: inventory[0].partNumber,
      requestedQuantity: 2,
      requestingOrganizationId: organizations[0]._id,
      requestingOrganizationName: organizations[0].name,
      supplierOrganizationId: organizations[1]._id,
      supplierOrganizationName: organizations[1].name,
      status: 'stock_confirmed',
      notes: 'Held at Loading Dock B for emergency courier pickup.',
      createdAt: minsAgo(25),
      updatedAt: minsAgo(14),
      history: [
        {
          id: 'rh-1',
          action: 'Reservation Created',
          status: 'pending',
          actor: 'Rajesh Deshmukh',
          note: 'Requested 2 units of 6314-2Z/C3 for Forging Press #04.',
          timestamp: minsAgo(25),
        },
        {
          id: 'rh-2',
          action: 'Physical Stock Confirmed',
          status: 'stock_confirmed',
          actor: 'Ananya Kulkarni',
          note: 'Shelf count verified (6 in stock, 4 above safety buffer). Ready for acceptance.',
          timestamp: minsAgo(14),
        },
      ],
    },
    {
      _id: 'res-4092',
      reservationNumber: 'RES-2026-4092',
      emergencyRequestId: 'er-8384',
      emergencyRequestNumber: 'ER-2026-8384',
      inventoryItemId: inventory[2]._id,
      componentName: inventory[2].name,
      partNumber: inventory[2].partNumber,
      requestedQuantity: 1,
      requestingOrganizationId: organizations[0]._id,
      requestingOrganizationName: organizations[0].name,
      supplierOrganizationId: organizations[1]._id,
      supplierOrganizationName: organizations[1].name,
      status: 'fulfilled',
      notes: 'Converted into replacement-backed lending agreement LA-2026-204.',
      createdAt: hoursAgo(17),
      updatedAt: hoursAgo(15),
      history: [
        {
          id: 'rh-92-1',
          action: 'Reservation Created',
          status: 'pending',
          actor: 'Rajesh Deshmukh',
          note: 'Emergency request for Conveyor Bay 01 gearhead.',
          timestamp: hoursAgo(17),
        },
        {
          id: 'rh-92-2',
          action: 'Reservation Fulfilled',
          status: 'fulfilled',
          actor: 'Ananya Kulkarni',
          note: 'Dispatched via dedicated van under LA-2026-204.',
          timestamp: hoursAgo(15),
        },
      ],
    },
  ];

  const lendingAgreements = [
    {
      _id: 'la-204',
      agreementNumber: 'LA-2026-204',
      emergencyRequestId: 'er-8384',
      emergencyRequestNumber: 'ER-2026-8384',
      componentName: 'Inline Helical Gearhead Drive Unit (10.2:1)',
      partNumber: 'SEW-R47-10.2',
      quantity: 1,
      borrowerOrganizationId: organizations[0]._id,
      borrowerOrganizationName: organizations[0].name,
      lenderOrganizationId: organizations[1]._id,
      lenderOrganizationName: organizations[1].name,
      status: 'replacement_committed',
      dueDate: daysFromNow(6),
      replacementPurchaseOrder: 'PO-VPF-2026-1198',
      expectedReplacementDate: daysFromNow(5),
      riskAssessment: {
        level: 'low',
        summary: 'Verified mutual-aid partner with 100% historical replenishment completion.',
        factors: [
          'Borrower facility verified in Hingna MIDC cluster',
          'OEM replacement PO already submitted to authorized distributor',
          'Lender retains 2 units above minimum safety stock',
        ],
      },
      inventorySafety: {
        safeToLend: true,
        currentStock: 3,
        minimumSafetyStock: 1,
        postLendBuffer: 2,
        explanation: 'Lending 1 unit preserves a 2-unit operational buffer at Deccan Drive & Bearing Systems.',
      },
      disputes: [],
      history: [
        {
          id: 'lh-1',
          action: 'Lending Agreement Accepted',
          status: 'accepted',
          actor: 'Ananya Kulkarni',
          note: 'Approved emergency lending transfer with 10-day OEM replacement window.',
          timestamp: hoursAgo(16),
        },
        {
          id: 'lh-2',
          action: 'Component Dispatched',
          status: 'dispatched',
          actor: 'Ananya Kulkarni',
          note: 'Gate pass GP-4412 issued; courier departed Hingna Phase II.',
          timestamp: hoursAgo(15.5),
        },
        {
          id: 'lh-3',
          action: 'Receipt Confirmed at Factory',
          status: 'received',
          actor: 'Rajesh Deshmukh',
          note: 'Unit inspected, mounted on Conveyor Bay 01, production restored.',
          timestamp: hoursAgo(14.5),
        },
        {
          id: 'lh-4',
          action: 'Replacement Commitment Logged',
          status: 'replacement_committed',
          actor: 'Rajesh Deshmukh',
          note: 'OEM replacement PO-VPF-2026-1198 scheduled for delivery.',
          timestamp: hoursAgo(10),
        },
      ],
      createdAt: hoursAgo(16.5),
      updatedAt: hoursAgo(10),
    },
    {
      _id: 'la-198',
      agreementNumber: 'LA-2026-198',
      emergencyRequestId: 'er-8350',
      emergencyRequestNumber: 'ER-2026-8350',
      componentName: 'CETOP 3 Hydraulic Valve Manifold Block (24V DC)',
      partNumber: 'HYD-4WE6-D62',
      quantity: 1,
      borrowerOrganizationId: organizations[0]._id,
      borrowerOrganizationName: organizations[0].name,
      lenderOrganizationId: organizations[2]._id,
      lenderOrganizationName: organizations[2].name,
      status: 'overdue',
      dueDate: hoursAgo(36),
      replacementPurchaseOrder: 'PO-VPF-2026-1140',
      expectedReplacementDate: hoursAgo(24),
      riskAssessment: {
        level: 'high',
        summary: 'Replenishment delivery passed committed due date by 36 hours.',
        factors: [
          'Carrier delay on OEM replenishment consignment',
          'Lender remaining inventory is at low_stock threshold (2 units)',
        ],
      },
      inventorySafety: {
        safeToLend: true,
        currentStock: 2,
        minimumSafetyStock: 1,
        postLendBuffer: 1,
        explanation: 'Lender currently operating at minimum safety stock until replacement arrives.',
      },
      disputes: [],
      history: [
        {
          id: 'lh-98-1',
          action: 'Agreement Created & Dispatched',
          status: 'dispatched',
          actor: 'Vikram Joshi',
          note: 'Released spare manifold block to Vidarbha Precision Forgings.',
          timestamp: hoursAgo(240),
        },
        {
          id: 'lh-98-2',
          action: 'Marked Overdue',
          status: 'overdue',
          actor: 'Tether System',
          note: 'Replacement receipt not yet verified past due window.',
          timestamp: hoursAgo(36),
        },
      ],
      createdAt: hoursAgo(244),
      updatedAt: hoursAgo(36),
    },
  ];

  const notifications = [
    {
      _id: 'notif-1',
      title: 'Stock confirmed for RES-2026-4109',
      message: 'Deccan Drive & Bearing Systems verified 6 units of 6314-2Z/C3 available for release.',
      type: 'reservation',
      read: false,
      link: '/reservations/res-4109',
      createdAt: minsAgo(14),
    },
    {
      _id: 'notif-2',
      title: '3 regional supplier matches ready',
      message: 'ER-2026-8402 matched compatible bearings within 4.9 km in Hingna & Butibori MIDC.',
      type: 'matching',
      read: false,
      link: '/emergency-requests/er-8402',
      createdAt: minsAgo(31),
    },
    {
      _id: 'notif-3',
      title: 'Clarification needed for ER-2026-8399',
      message: 'Confirm coil voltage and seal elastomer to finalize hydraulic manifold identification.',
      type: 'identification',
      read: false,
      link: '/emergency-requests/er-8399',
      createdAt: minsAgo(95),
    },
    {
      _id: 'notif-4',
      title: 'Replacement due reminder · LA-2026-198',
      message: 'Lending agreement LA-2026-198 with Central India Industrial Spares Hub is overdue.',
      type: 'lending',
      read: true,
      link: '/lending-agreements/la-198',
      createdAt: hoursAgo(12),
    },
  ];

  return {
    organizations,
    users,
    emergencyRequests,
    matchesByRequest,
    inventory,
    reservations,
    lendingAgreements,
    notifications,
    csvPreviews: {},
  };
}

let store: DemoStore | null = null;

export function getDemoStore(): DemoStore {
  if (!store) {
    store = createInitialDemoStore();
  }
  return store;
}

export function resetDemoStore(): void {
  store = createInitialDemoStore();
}

export function getCurrentDemoUser(): any {
  const s = getDemoStore();
  return s.users[getDemoPersona()];
}

export function delayDemo<T>(value: T, ms = 220): Promise<T> {
  return new Promise((resolve) => {
    window.setTimeout(() => resolve(value), ms);
  });
}
