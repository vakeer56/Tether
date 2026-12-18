import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { EmergencyRequest, generateRequestCode } from '../models/EmergencyRequest.js';
import { Organization } from '../models/Organization.js';
import { User } from '../models/User.js';

async function seedPhase3() {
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

    if (!vidarbhaOrg || !nagpurAutoOrg) {
      throw new Error(
        'Base Hingna MIDC demo organizations not found. Run `npm run seed` first before `npm run seed:phase3`.'
      );
    }

    const ananya = await User.findOne({ email: 'ananya@vidarbhacnc.local' });
    const rohan = await User.findOne({ email: 'rohan@nagpurauto.local' });

    if (!ananya || !rohan) {
      throw new Error(
        'Base demo factory users not found. Run `npm run seed` first before `npm run seed:phase3`.'
      );
    }

    // Only reset Phase 3 demo emergency requests; never modify existing orgs, users, inventory, or real requests
    const deleted = await EmergencyRequest.deleteMany({ isDemo: true });

    const now = Date.now();
    const hoursAgo = (hrs) => new Date(now - hrs * 3_600_000);

    const demoRequests = [
      // 1. CNC spindle bearing failure (Incomplete: missing seal/clearance suffix -> needs_clarification)
      {
        requestId: generateRequestCode(hoursAgo(2.5)),
        requesterOrganizationId: vidarbhaOrg._id,
        createdBy: ananya._id,
        machineName: 'Mazak Quick Turn 200 CNC Turning Center',
        machineModel: 'QT-200MY',
        breakdownDescription:
          'Our CNC turning center spindle bearing seized with severe vibration. The outer ring marking appears to be SKF 6207, but the seal suffix is worn off. We urgently need two replacement bearings.',
        originalSubmission: {
          machineName: 'Mazak Quick Turn 200 CNC Turning Center',
          machineModel: 'QT-200MY',
          breakdownDescription:
            'Our CNC turning center spindle bearing seized with severe vibration. The outer ring marking appears to be SKF 6207, but the seal suffix is worn off. We urgently need two replacement bearings.',
          quantity: 2,
          submittedAt: hoursAgo(2.5),
        },
        componentName: 'Spindle Bearing',
        manufacturer: 'SKF',
        partNumber: '6207',
        category: 'Bearing',
        specifications: { inner_diameter: '35mm', outer_diameter: '72mm', width: '17mm' },
        quantity: 2,
        urgency: 'critical',
        maximumDistanceKm: 25,
        location: vidarbhaOrg.location,
        breakdownTimestamp: hoursAgo(2.5),
        hourlyDowntimeCost: 18500,
        extractedRequirements: {
          identificationSource: 'RULE_BASED',
          providerStatus: 'missing_api_key',
          componentName: 'Spindle Bearing',
          category: 'Bearing',
          manufacturer: 'SKF',
          partNumber: '6207',
          quantity: 2,
          specifications: {},
          missingSpecifications: ['Seal/shield and clearance suffix (e.g., 2RS, ZZ, C3)'],
          confidence: 0.75,
          evidence: [
            {
              field: 'manufacturer',
              value: 'SKF',
              source: 'USER_PROVIDED',
              confidence: 0.92,
              rationale: "Explicitly mentioned manufacturer 'SKF' in text.",
            },
            {
              field: 'part_number',
              value: '6207',
              source: 'USER_PROVIDED',
              confidence: 0.86,
              rationale: "Extracted explicit part number / marking token '6207' from text.",
            },
          ],
          alternativeCandidates: [],
          extractedAt: hoursAgo(2.4),
        },
        identificationConfidence: 0.75,
        identificationSource: 'RULE_BASED',
        missingInformation: ['Seal/shield and clearance suffix (e.g., 2RS, ZZ, C3)'],
        clarificationQuestions: [
          {
            questionId: 'q_seal_or_suffix',
            field: 'specifications.seal_or_suffix',
            question:
              'What is the complete model suffix on the bearing (such as 2RS rubber seal, ZZ metal shield, or C3 internal clearance)?',
            reason:
              'An open bearing or wrong seal/clearance suffix can fail prematurely on high-speed spindles.',
            priority: 'high',
            status: 'pending',
            round: 1,
            askedAt: hoursAgo(2.4),
          },
        ],
        status: 'needs_clarification',
        statusHistory: [
          {
            fromStatus: null,
            toStatus: 'submitted',
            changedBy: ananya._id,
            changedAt: hoursAgo(2.5),
            note: 'Emergency breakdown request created',
          },
          {
            fromStatus: 'submitted',
            toStatus: 'needs_clarification',
            changedBy: ananya._id,
            changedAt: hoursAgo(2.4),
            note: 'Component identification completed via RULE_BASED (confidence: 0.75)',
          },
        ],
        isDemo: true,
      },

      // 2. Conveyor belt failure (Incomplete, newly submitted, optional hourlyDowntimeCost omitted -> null)
      {
        requestId: generateRequestCode(hoursAgo(1.2)),
        requesterOrganizationId: nagpurAutoOrg._id,
        createdBy: rohan._id,
        machineName: 'Packaging Line Transfer Conveyor #3',
        machineModel: ' BeltDrive-CV300',
        breakdownDescription:
          'Main drive V-belt snapped on transfer conveyor pulley. Printing on belt back is rubbed off; pulley groove appears to be classical B-section, length unknown. Need 2 replacement belts.',
        originalSubmission: {
          machineName: 'Packaging Line Transfer Conveyor #3',
          machineModel: 'BeltDrive-CV300',
          breakdownDescription:
            'Main drive V-belt snapped on transfer conveyor pulley. Printing on belt back is rubbed off; pulley groove appears to be classical B-section, length unknown. Need 2 replacement belts.',
          quantity: 2,
          submittedAt: hoursAgo(1.2),
        },
        componentName: null,
        manufacturer: null,
        partNumber: null,
        category: 'Belt',
        specifications: { profile: 'B' },
        quantity: 2,
        urgency: 'high',
        maximumDistanceKm: 30,
        location: nagpurAutoOrg.location,
        breakdownTimestamp: hoursAgo(1.2),
        hourlyDowntimeCost: null,
        status: 'submitted',
        statusHistory: [
          {
            fromStatus: null,
            toStatus: 'submitted',
            changedBy: rohan._id,
            changedAt: hoursAgo(1.2),
            note: 'Emergency breakdown request created',
          },
        ],
        isDemo: true,
      },

      // 3. Industrial motor failure (Complete & human-confirmed -> eligible for Phase 4 matching)
      {
        requestId: generateRequestCode(hoursAgo(4.0)),
        requesterOrganizationId: vidarbhaOrg._id,
        createdBy: ananya._id,
        machineName: 'High-Pressure Coolant Pump Unit #2',
        machineModel: 'HPC-550',
        breakdownDescription:
          '3-phase 5.5 kW 1440 RPM foot-mounted induction motor suffered stator winding insulation failure. Nameplate reads Siemens 1LE1001-1CB23-4AA4, 415V AC, frame 132S, B3 mounting. Need 1 motor immediately.',
        originalSubmission: {
          machineName: 'High-Pressure Coolant Pump Unit #2',
          machineModel: 'HPC-550',
          breakdownDescription:
            '3-phase 5.5 kW 1440 RPM foot-mounted induction motor suffered stator winding insulation failure. Nameplate reads Siemens 1LE1001-1CB23-4AA4, 415V AC, frame 132S, B3 mounting. Need 1 motor immediately.',
          quantity: 1,
          submittedAt: hoursAgo(4.0),
        },
        componentName: 'Siemens 1LE1 5.5 kW 3-Phase Induction Motor',
        manufacturer: 'Siemens',
        partNumber: '1LE1001-1CB23-4AA4',
        category: 'Motor',
        specifications: {
          power_kw: 5.5,
          rpm: 1440,
          voltage: '415VAC',
          phase: '3-phase',
          frame: '132S',
          mounting: 'B3',
        },
        quantity: 1,
        urgency: 'critical',
        maximumDistanceKm: 40,
        location: vidarbhaOrg.location,
        breakdownTimestamp: hoursAgo(4.0),
        hourlyDowntimeCost: 14000,
        extractedRequirements: {
          identificationSource: 'RULE_BASED',
          providerStatus: 'missing_api_key',
          componentName: 'Induction Motor',
          category: 'Motor',
          manufacturer: 'Siemens',
          partNumber: '1LE1001-1CB23-4AA4',
          quantity: 1,
          specifications: {
            power_kw: 5.5,
            rpm: 1440,
            voltage: '415VAC',
            phase: '3-phase',
            frame: '132S',
            mounting: 'B3',
          },
          missingSpecifications: [],
          confidence: 0.88,
          extractedAt: hoursAgo(3.9),
        },
        userCorrectedRequirements: {
          componentName: 'Siemens 1LE1 5.5 kW 3-Phase Induction Motor',
          category: 'Motor',
          manufacturer: 'Siemens',
          partNumber: '1LE1001-1CB23-4AA4',
          quantity: 1,
          specifications: {
            power_kw: 5.5,
            rpm: 1440,
            voltage: '415VAC',
            phase: '3-phase',
            frame: '132S',
            mounting: 'B3',
          },
          notes: 'Verified shaft 38mm keyway against pump coupling drawing.',
          updatedBy: ananya._id,
          updatedAt: hoursAgo(3.8),
        },
        confirmedRequirements: {
          componentName: 'Siemens 1LE1 5.5 kW 3-Phase Induction Motor',
          category: 'Motor',
          manufacturer: 'Siemens',
          partNumber: '1LE1001-1CB23-4AA4',
          quantity: 1,
          specifications: {
            power_kw: 5.5,
            rpm: 1440,
            voltage: '415VAC',
            phase: '3-phase',
            frame: '132S',
            mounting: 'B3',
          },
          notes: 'Verified shaft 38mm keyway against pump coupling drawing.',
          eligibleForCompatibilityMatching: true,
          confirmedBy: ananya._id,
          confirmedAt: hoursAgo(3.8),
        },
        confirmedBy: ananya._id,
        confirmedAt: hoursAgo(3.8),
        identificationConfidence: 0.88,
        identificationSource: 'RULE_BASED',
        missingInformation: [],
        status: 'confirmed',
        statusHistory: [
          {
            fromStatus: null,
            toStatus: 'submitted',
            changedBy: ananya._id,
            changedAt: hoursAgo(4.0),
            note: 'Emergency breakdown request created',
          },
          {
            fromStatus: 'submitted',
            toStatus: 'identified',
            changedBy: ananya._id,
            changedAt: hoursAgo(3.9),
            note: 'Component identification completed via RULE_BASED (confidence: 0.88)',
          },
          {
            fromStatus: 'identified',
            toStatus: 'confirmed',
            changedBy: ananya._id,
            changedAt: hoursAgo(3.8),
            note: 'Requirements reviewed and confirmed by user',
          },
        ],
        isDemo: true,
      },

      // 4. Proximity sensor failure (Complete extraction, identified and awaiting human review/confirmation)
      {
        requestId: generateRequestCode(hoursAgo(0.8)),
        requesterOrganizationId: nagpurAutoOrg._id,
        createdBy: rohan._id,
        machineName: 'Robotic Palletizer Index Table',
        machineModel: 'PAL-IX4',
        breakdownDescription:
          'Omron M18 inductive proximity sensor E2B-M18KN16-WP-B1 sheared by shifted pallet. Specs: PNP NO output, 16mm sensing distance, 10-30VDC. Urgently need 3 pcs.',
        originalSubmission: {
          machineName: 'Robotic Palletizer Index Table',
          machineModel: 'PAL-IX4',
          breakdownDescription:
            'Omron M18 inductive proximity sensor E2B-M18KN16-WP-B1 sheared by shifted pallet. Specs: PNP NO output, 16mm sensing distance, 10-30VDC. Urgently need 3 pcs.',
          quantity: 3,
          submittedAt: hoursAgo(0.8),
        },
        componentName: 'Inductive Proximity Sensor',
        manufacturer: 'Omron',
        partNumber: 'E2B-M18KN16-WP-B1',
        category: 'Sensor',
        specifications: {
          sensor_type: 'inductive',
          thread: 'M18',
          sensing_distance: '16mm',
          output: 'PNP NO',
          voltage: '10-30VDC',
        },
        quantity: 3,
        urgency: 'high',
        maximumDistanceKm: 20,
        location: nagpurAutoOrg.location,
        breakdownTimestamp: hoursAgo(0.8),
        hourlyDowntimeCost: 9200,
        extractedRequirements: {
          identificationSource: 'RULE_BASED',
          providerStatus: 'missing_api_key',
          componentName: 'Inductive Proximity Sensor',
          category: 'Sensor',
          manufacturer: 'Omron',
          partNumber: 'E2B-M18KN16-WP-B1',
          quantity: 3,
          specifications: {
            sensor_type: 'inductive',
            thread: 'M18',
            sensing_distance: '16mm',
            output: 'PNP NO',
            voltage: '10-30VDC',
          },
          missingSpecifications: [],
          confidence: 0.88,
          extractedAt: hoursAgo(0.75),
        },
        identificationConfidence: 0.88,
        identificationSource: 'RULE_BASED',
        missingInformation: [],
        status: 'identified',
        statusHistory: [
          {
            fromStatus: null,
            toStatus: 'submitted',
            changedBy: rohan._id,
            changedAt: hoursAgo(0.8),
            note: 'Emergency breakdown request created',
          },
          {
            fromStatus: 'submitted',
            toStatus: 'identified',
            changedBy: rohan._id,
            changedAt: hoursAgo(0.75),
            note: 'Component identification completed via RULE_BASED (confidence: 0.88)',
          },
        ],
        isDemo: true,
      },

      // 5. Hydraulic valve failure (Incomplete: missing solenoid coil voltage & spool configuration)
      {
        requestId: generateRequestCode(hoursAgo(1.75)),
        requesterOrganizationId: vidarbhaOrg._id,
        createdBy: ananya._id,
        machineName: 'Fixture Hydraulic Clamping Power Pack',
        machineModel: 'HPP-315B',
        breakdownDescription:
          'Hydraulic directional control valve stuck on NG6 / CETOP 3 clamping manifold (315 bar system). Solenoid coil housing charred so coil voltage and Yuken spool code are illegible. Need 1 valve.',
        originalSubmission: {
          machineName: 'Fixture Hydraulic Clamping Power Pack',
          machineModel: 'HPP-315B',
          breakdownDescription:
            'Hydraulic directional control valve stuck on NG6 / CETOP 3 clamping manifold (315 bar system). Solenoid coil housing charred so coil voltage and Yuken spool code are illegible. Need 1 valve.',
          quantity: 1,
          submittedAt: hoursAgo(1.75),
        },
        componentName: 'Hydraulic Directional Control Valve',
        manufacturer: 'Yuken',
        partNumber: null,
        category: 'Valve',
        specifications: {
          media_type: 'hydraulic',
          port_size: 'NG6',
          pressure: '315 bar',
        },
        quantity: 1,
        urgency: 'medium',
        maximumDistanceKm: 35,
        location: vidarbhaOrg.location,
        breakdownTimestamp: hoursAgo(1.75),
        hourlyDowntimeCost: 11000,
        extractedRequirements: {
          identificationSource: 'RULE_BASED',
          providerStatus: 'missing_api_key',
          componentName: 'Hydraulic Directional Control Valve',
          category: 'Valve',
          manufacturer: 'Yuken',
          partNumber: null,
          quantity: 1,
          specifications: {
            media_type: 'hydraulic',
            port_size: 'NG6',
            pressure: '315 bar',
          },
          missingSpecifications: [
            'Port/position function (e.g., 5/2 monostable, 4/3 tandem, 2/2 NC)',
            'Solenoid coil voltage',
          ],
          confidence: 0.61,
          extractedAt: hoursAgo(1.7),
        },
        identificationConfidence: 0.61,
        identificationSource: 'RULE_BASED',
        missingInformation: [
          'Port/position function (e.g., 5/2 monostable, 4/3 tandem, 2/2 NC)',
          'Solenoid coil voltage',
        ],
        clarificationQuestions: [
          {
            questionId: 'q_function',
            field: 'specifications.function',
            question:
              'What is the valve port/position configuration and actuation (e.g., 5/2 monostable solenoid, 5/3 closed-center, or 4/3 directional)?',
            reason: 'Controls actuator direction and fail-safe position on power loss.',
            priority: 'high',
            status: 'pending',
            round: 1,
            askedAt: hoursAgo(1.7),
          },
          {
            questionId: 'q_coil_voltage',
            field: 'specifications.coil_voltage',
            question:
              'If solenoid-operated, what is the coil voltage (e.g., 24V DC, 110V AC, or 230V AC)?',
            reason: 'Wrong coil voltage causes immediate coil burnout or failure to shift.',
            priority: 'high',
            status: 'pending',
            round: 1,
            askedAt: hoursAgo(1.7),
          },
        ],
        status: 'needs_clarification',
        statusHistory: [
          {
            fromStatus: null,
            toStatus: 'submitted',
            changedBy: ananya._id,
            changedAt: hoursAgo(1.75),
            note: 'Emergency breakdown request created',
          },
          {
            fromStatus: 'submitted',
            toStatus: 'needs_clarification',
            changedBy: ananya._id,
            changedAt: hoursAgo(1.7),
            note: 'Component identification completed via RULE_BASED (confidence: 0.61)',
          },
        ],
        isDemo: true,
      },
    ];

    const inserted = await EmergencyRequest.insertMany(demoRequests);
    console.log(
      `Phase 3 demo seed complete: replaced ${deleted.deletedCount} previous demo request(s) with ${inserted.length} Hingna MIDC demo emergency requests (isDemo: true).`
    );
  } catch (error) {
    console.error('Phase 3 seed failed:', error.message);
    process.exitCode = 1;
  } finally {
    await disconnectDatabase();
  }
}

seedPhase3();
