import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { EmergencyRequest, generateRequestCode } from '../models/EmergencyRequest.js';
import { InventoryItem } from '../models/InventoryItem.js';
import { MatchResult } from '../models/MatchResult.js';
import { Organization } from '../models/Organization.js';
import { User } from '../models/User.js';

const PHASE4_TAG = 'phase4_matching_demo';

async function upsertPhase4Organization(fields) {
  const existing = await Organization.findOne({ name: fields.name, isDemo: true });
  if (existing) {
    Object.assign(existing, fields);
    await existing.save();
    return existing;
  }
  return Organization.create({ ...fields, isDemo: true });
}

async function upsertPhase4InventoryItem(filterKey, fields) {
  const existing = await InventoryItem.findOne({
    organizationId: fields.organizationId,
    'specifications.phase4ScenarioKey': filterKey,
    isDemo: true,
  });
  if (existing) {
    Object.assign(existing, fields);
    await existing.save();
    return existing;
  }
  return InventoryItem.create({ ...fields, isDemo: true });
}

async function seedPhase4() {
  try {
    await connectDatabase();

    const vidarbhaOrg = await Organization.findOne({
      name: 'Vidarbha Precision CNC Works',
      isDemo: true,
    });
    const nagpurAutoOrg = await Organization.findOne({
      name: 'Nagpur Industrial Automation Pvt Ltd',
      isDemo: true,
    });
    const centralBearingsOrg = await Organization.findOne({
      name: 'Central India Bearings & Spares',
      isDemo: true,
    });
    const hingnaDepotOrg = await Organization.findOne({
      name: 'Hingna Logistics & MRO Depot',
      isDemo: true,
    });

    if (!vidarbhaOrg || !nagpurAutoOrg || !centralBearingsOrg || !hingnaDepotOrg) {
      throw new Error(
        'Base Hingna MIDC demo organizations not found. Run `npm run seed` first.'
      );
    }

    const ananya = await User.findOne({ email: 'ananya@vidarbhacnc.local' });
    if (!ananya) {
      throw new Error('Demo user ananya@vidarbhacnc.local not found. Run `npm run seed` first.');
    }

    // Add a verified distant supplier in Butibori MIDC (~22 km away) and Pune (~570 km / Wardha ~65 km)
    // Wait: Wardha MIDC (~62 km from Hingna MIDC) tests both 25km exclusion & 75km inclusion!
    const butiboriOrg = await upsertPhase4Organization({
      name: 'Butibori Precision MRO Hub',
      type: 'warehouse',
      address: 'Plot D-19, Butibori MIDC, Nagpur, Maharashtra 441122',
      location: { type: 'Point', coordinates: [78.9408, 20.9225] }, // ~19.9 km south of Hingna MIDC
      contact: {
        phone: '+91-7104-265100',
        email: 'stock@butiborimro.local',
        contactPerson: 'Karan Verma',
      },
      verificationStatus: 'verified',
    });

    const wardhaOrg = await upsertPhase4Organization({
      name: 'Wardha Industrial Spares Depot',
      type: 'dealer',
      address: 'Plot B-04, MIDC Deoli Road, Wardha, Maharashtra 442001',
      location: { type: 'Point', coordinates: [78.6022, 20.7453] }, // ~56 km SW of Hingna MIDC
      contact: {
        phone: '+91-7152-240900',
        email: 'dispatch@wardhaspares.local',
        contactPerson: 'Nikhil Deshpande',
      },
      verificationStatus: 'verified',
    });

    // Seed realistic matching scenario inventory items (tagged so existing items are untouched)
    const itemsToSeed = [
      // 1. Exact SKF 6205-2RS1 match (Central India Bearings, higher price ₹1,450, closer ~0.64 km)
      {
        key: 'exact_skf_6205_central',
        data: {
          organizationId: centralBearingsOrg._id,
          partName: 'SKF 6205-2RS1 Deep Groove Ball Bearing',
          partNumber: '6205-2RS1',
          manufacturer: 'SKF',
          category: 'Bearing',
          description: 'OEM sealed deep groove ball bearing 25x52x15mm.',
          specifications: {
            inner_diameter: '25mm',
            outer_diameter: '52mm',
            width: '15mm',
            seal_type: '2RS1',
            phase4ScenarioKey: 'exact_skf_6205_central',
            phase4Tag: PHASE4_TAG,
          },
          condition: 'new',
          quantity: 10,
          reservedQuantity: 0,
          unit: 'pcs',
          price: 1450,
          estimatedValue: 1450,
          availability: true,
        },
      },
      // 2. Multiple eligible suppliers with different prices (Butibori ~19.9 km, lower price ₹1,120)
      {
        key: 'exact_skf_6205_butibori_cheaper',
        data: {
          organizationId: butiboriOrg._id,
          partName: 'SKF 6205-2RS1 Deep Groove Ball Bearing',
          partNumber: '6205-2RS1',
          manufacturer: 'SKF',
          category: 'Bearing',
          description: 'Bulk stock SKF 6205-2RS1 bearing at Butibori warehouse.',
          specifications: {
            inner_diameter: '25mm',
            outer_diameter: '52mm',
            width: '15mm',
            seal_type: '2RS1',
            phase4ScenarioKey: 'exact_skf_6205_butibori_cheaper',
            phase4Tag: PHASE4_TAG,
          },
          condition: 'new',
          quantity: 18,
          reservedQuantity: 2,
          unit: 'pcs',
          price: 1120,
          estimatedValue: 1120,
          availability: true,
        },
      },
      // 3. Same bearing with incompatible suffix (SKF 6205-ZZ metal shield -> incompatible)
      {
        key: 'incompatible_suffix_6205_zz',
        data: {
          organizationId: hingnaDepotOrg._id,
          partName: 'SKF 6205-ZZ Shielded Ball Bearing',
          partNumber: '6205-ZZ',
          manufacturer: 'SKF',
          category: 'Bearing',
          description: 'Metal-shielded 6205-ZZ bearing (not contact rubber sealed).',
          specifications: {
            inner_diameter: '25mm',
            outer_diameter: '52mm',
            width: '15mm',
            seal_type: 'ZZ',
            phase4ScenarioKey: 'incompatible_suffix_6205_zz',
            phase4Tag: PHASE4_TAG,
          },
          condition: 'new',
          quantity: 8,
          reservedQuantity: 0,
          unit: 'pcs',
          price: 1200,
          estimatedValue: 1200,
          availability: true,
        },
      },
      // 4. Different manufacturer with documented alternative (FAG 6205-2RSR)
      {
        key: 'compatible_alt_fag_6205_2rsr',
        data: {
          organizationId: centralBearingsOrg._id,
          partName: 'FAG 6205-2RSR Deep Groove Ball Bearing',
          partNumber: '6205-2RSR',
          manufacturer: 'FAG',
          category: 'Bearing',
          description: 'Schaeffler FAG sealed equivalent to SKF 6205-2RS1.',
          specifications: {
            inner_diameter: '25mm',
            outer_diameter: '52mm',
            width: '15mm',
            seal_type: '2RSR',
            compatible_part_numbers: ['6205-2RS1', '6205-2RS'],
            phase4ScenarioKey: 'compatible_alt_fag_6205_2rsr',
            phase4Tag: PHASE4_TAG,
          },
          condition: 'new',
          quantity: 6,
          reservedQuantity: 0,
          unit: 'pcs',
          price: 1380,
          estimatedValue: 1380,
          availability: true,
        },
      },
      // 5. Missing critical specifications (bare 6205 without seal/dimensions -> unverified_alternative)
      {
        key: 'missing_specs_6205_unverified',
        data: {
          organizationId: hingnaDepotOrg._id,
          partName: '6205 Series Ball Bearing (Unverified Stock)',
          partNumber: '6205',
          manufacturer: 'NSK',
          category: 'Bearing',
          description: 'Legacy shelf bearing without verified seal or dimension sheet.',
          specifications: {
            phase4ScenarioKey: 'missing_specs_6205_unverified',
            phase4Tag: PHASE4_TAG,
          },
          condition: 'new',
          quantity: 5,
          reservedQuantity: 0,
          unit: 'pcs',
          price: 0,
          estimatedValue: 900,
          availability: true,
        },
      },
      // 6. Nearby supplier with insufficient available stock (qty 2, reserved 1 -> available 1 < 2)
      {
        key: 'insufficient_stock_nagpur_auto',
        data: {
          organizationId: nagpurAutoOrg._id,
          partName: 'SKF 6205-2RS1 Deep Groove Ball Bearing',
          partNumber: '6205-2RS1',
          manufacturer: 'SKF',
          category: 'Bearing',
          description: 'Only 1 unit unreserved after internal maintenance allocation.',
          specifications: {
            inner_diameter: '25mm',
            outer_diameter: '52mm',
            width: '15mm',
            seal_type: '2RS1',
            phase4ScenarioKey: 'insufficient_stock_nagpur_auto',
            phase4Tag: PHASE4_TAG,
          },
          condition: 'new',
          quantity: 2,
          reservedQuantity: 1,
          unit: 'pcs',
          price: 1500,
          estimatedValue: 1500,
          availability: true,
        },
      },
      // 7. Distant supplier with sufficient stock (~56 km in Wardha MIDC)
      {
        key: 'distant_supplier_wardha',
        data: {
          organizationId: wardhaOrg._id,
          partName: 'SKF 6205-2RS1 Deep Groove Ball Bearing',
          partNumber: '6205-2RS1',
          manufacturer: 'SKF',
          category: 'Bearing',
          description: 'Distant regional stock in Wardha MIDC.',
          specifications: {
            inner_diameter: '25mm',
            outer_diameter: '52mm',
            width: '15mm',
            seal_type: '2RS1',
            phase4ScenarioKey: 'distant_supplier_wardha',
            phase4Tag: PHASE4_TAG,
          },
          condition: 'new',
          quantity: 24,
          reservedQuantity: 0,
          unit: 'pcs',
          price: 1180,
          estimatedValue: 1180,
          availability: true,
        },
      },
      // 8. Unavailable inventory (availability: false)
      {
        key: 'unavailable_skf_6205',
        data: {
          organizationId: nagpurAutoOrg._id,
          partName: 'SKF 6205-2RS1 Deep Groove Ball Bearing (Quarantined)',
          partNumber: '6205-2RS1',
          manufacturer: 'SKF',
          category: 'Bearing',
          description: 'Marked unavailable pending incoming QA inspection.',
          specifications: {
            inner_diameter: '25mm',
            outer_diameter: '52mm',
            width: '15mm',
            seal_type: '2RS1',
            phase4ScenarioKey: 'unavailable_skf_6205',
            phase4Tag: PHASE4_TAG,
          },
          condition: 'new',
          quantity: 10,
          reservedQuantity: 0,
          unit: 'pcs',
          price: 1400,
          estimatedValue: 1400,
          availability: false,
        },
      },
      // 9. Incorrect voltage motor (230V instead of 415V for Phase 3 Siemens motor request)
      {
        key: 'incorrect_voltage_motor_230v',
        data: {
          organizationId: butiboriOrg._id,
          partName: 'Siemens 5.5 kW 230V Induction Motor',
          partNumber: '1LE1001-1CB23-230V',
          manufacturer: 'Siemens',
          category: 'Motor',
          description: '5.5 kW 1440 RPM motor wound for 230V (incompatible with 415V supply).',
          specifications: {
            power_kw: 5.5,
            rpm: 1440,
            voltage: '230VAC',
            phase: '3-phase',
            frame: '132S',
            mounting: 'B3',
            phase4ScenarioKey: 'incorrect_voltage_motor_230v',
            phase4Tag: PHASE4_TAG,
          },
          condition: 'new',
          quantity: 2,
          reservedQuantity: 0,
          unit: 'units',
          price: 33000,
          estimatedValue: 33000,
          availability: true,
        },
      },
    ];

    for (const itemSpec of itemsToSeed) {
      await upsertPhase4InventoryItem(itemSpec.key, itemSpec.data);
    }

    // Ensure a confirmed SKF 6205-2RS1 EmergencyRequest exists for Vidarbha CNC Works
    let confirmedBearingReq = await EmergencyRequest.findOne({
      requesterOrganizationId: vidarbhaOrg._id,
      'confirmedRequirements.partNumber': '6205-2RS1',
      isDemo: true,
      isDeleted: false,
    });

    if (!confirmedBearingReq) {
      const now = new Date();
      confirmedBearingReq = await EmergencyRequest.create({
        requestId: generateRequestCode(now),
        requesterOrganizationId: vidarbhaOrg._id,
        createdBy: ananya._id,
        machineName: 'Haas VF-2SS Vertical Machining Center',
        machineModel: 'VF-2SS',
        breakdownDescription:
          'Spindle bearing SKF 6205-2RS1 seized (25x52x15mm). Confirmed 2 replacement bearings urgently needed.',
        originalSubmission: {
          machineName: 'Haas VF-2SS Vertical Machining Center',
          machineModel: 'VF-2SS',
          breakdownDescription:
            'Spindle bearing SKF 6205-2RS1 seized (25x52x15mm). Confirmed 2 replacement bearings urgently needed.',
          quantity: 2,
          submittedAt: now,
        },
        componentName: 'SKF 6205-2RS1 Deep Groove Ball Bearing',
        manufacturer: 'SKF',
        partNumber: '6205-2RS1',
        category: 'Bearing',
        specifications: {
          inner_diameter: '25mm',
          outer_diameter: '52mm',
          width: '15mm',
          seal_type: '2RS1',
          phase4Tag: PHASE4_TAG,
        },
        confirmedRequirements: {
          componentName: 'SKF 6205-2RS1 Deep Groove Ball Bearing',
          category: 'Bearing',
          manufacturer: 'SKF',
          partNumber: '6205-2RS1',
          quantity: 2,
          specifications: {
            inner_diameter: '25mm',
            outer_diameter: '52mm',
            width: '15mm',
            seal_type: '2RS1',
          },
          notes: 'Phase 4 matching demonstration confirmed bearing request',
          eligibleForCompatibilityMatching: true,
          confirmedBy: ananya._id,
          confirmedAt: now,
        },
        confirmedBy: ananya._id,
        confirmedAt: now,
        identificationConfidence: 0.96,
        identificationSource: 'AI_PROVIDER',
        quantity: 2,
        urgency: 'critical',
        maximumDistanceKm: 25,
        location: vidarbhaOrg.location,
        breakdownTimestamp: new Date(now.getTime() - 1.5 * 3_600_000),
        hourlyDowntimeCost: 18500,
        status: 'confirmed',
        statusHistory: [
          {
            fromStatus: null,
            toStatus: 'confirmed',
            changedBy: ananya._id,
            changedAt: now,
            note: 'Phase 4 matching demo confirmed bearing request',
          },
        ],
        isDemo: true,
      });
    }

    // Clear any stale demo MatchResults only for this seeded request before cleanly exiting
    await MatchResult.deleteMany({
      emergencyRequestId: confirmedBearingReq._id,
      isDemo: true,
    });

    console.log(
      `Phase 4 demo seed complete: added/updated ${itemsToSeed.length} matching scenario inventory items, 2 verified regional suppliers (Butibori ~20 km, Wardha ~56 km), and confirmed bearing request ${confirmedBearingReq.requestId} (isDemo: true).`
    );
  } catch (error) {
    console.error('Phase 4 seed failed:', error.message);
    process.exitCode = 1;
  } finally {
    await disconnectDatabase();
  }
}

seedPhase4();
