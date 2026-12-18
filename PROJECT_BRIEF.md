# PROJECT_BRIEF.md

# Tether
## AI-Powered Industrial Spare-Part Discovery and Emergency Recovery Network

## 1. Product Overview

Tether is an AI-powered industrial collaboration platform that connects manufacturing factories, spare-part dealers, warehouses, and repair shops through a shared digital network.

Its primary objective is to reduce industrial production downtime by helping factories quickly identify, locate, verify, and obtain urgently required spare parts from nearby organizations.

A factory may experience a complete production stoppage because of a failed bearing, motor, sensor, belt, valve, or another relatively small component.

The required component may already be available at a nearby factory, warehouse, dealer, or repair shop.

However, the factory experiencing the breakdown often has no visibility into that inventory.

Tether solves this discovery and coordination problem.

**Initial demonstration geography:** Hingna MIDC, Nagpur, Maharashtra, India.

## 2. Problem Statement

Industrial spare-part procurement is often fragmented.

When a machine breaks down:

1. The maintenance team identifies the failed component.
2. Employees search internal inventory.
3. They contact existing vendors.
4. They search external suppliers.
5. They compare technical specifications.
6. They arrange procurement and transportation.

This process can consume valuable time.

Meanwhile, an identical or compatible spare part might be available nearby but remain undiscovered.

A second problem appears when the available component belongs to another factory.

That factory may be willing to lend the component temporarily but cannot afford to leave its own production line exposed.

There needs to be a coordinated system that facilitates emergency spare-part discovery while addressing the lender's replacement concerns.

## 3. Proposed Solution

Tether creates a shared industrial spare-part discovery network.

Factories, warehouses, dealers, and repair shops can register their organizations and list their available inventory.

When a factory experiences a breakdown, it can create an emergency request by entering a description or uploading an image of the failed component.

The platform helps identify the required spare part, searches the network, ranks possible suppliers, and coordinates reservations or temporary lending.

The distinguishing capability is **replacement-backed lending**.

A factory can temporarily lend its spare part while the borrowing organization commits to replacing it within an agreed period.

This makes emergency collaboration more practical because the lender has a defined recovery arrangement.

## 4. Target Users

### A. Factories
- Maintain spare-part inventories.
- Create emergency breakdown requests.
- Discover nearby inventory.
- Purchase or temporarily borrow components.
- Offer inventory to other organizations.

### B. Spare-part Dealers
- List available stock.
- Receive urgent purchase requests.
- Confirm availability.
- Reserve inventory.

### C. Warehouses
- Publish available stock.
- Handle bulk inventory.
- Respond to emergency demand.

### D. Repair Shops
- List refurbished or repaired components.
- Offer repair-related assistance.
- Provide alternative replacement options.

## 5. Core Product Modules

### Module 1: Organization and User Management

Organizations must register with:

- Organization name.
- Organization type.
- Address.
- Geographic coordinates or location.
- Contact information.
- Verification status.

Organization types:

- Factory
- Dealer
- Warehouse
- Repair shop

Users belong to organizations.

Implement role-based permissions where appropriate.

For the MVP, provide a simple verification status controlled by an administrator or demo setup.

### Module 2: Inventory Management

Organizations can:

- Add spare parts.
- Edit inventory.
- Delete inventory.
- Update stock quantities.
- Mark items as available or unavailable.
- View incoming reservation requests.

Each inventory item should support:

- Part name.
- Part number.
- Manufacturer.
- Category.
- Description.
- Technical specifications.
- Condition.
- Quantity.
- Unit.
- Price or estimated value.
- Availability.
- Organization.
- Location.

Use structured attributes wherever possible.

Support CSV inventory import as a priority.

Inventory import must include a preview and confirmation step.

Do not treat unverified OCR output as confirmed inventory.

### Module 3: Emergency Breakdown Requests

A factory user can create an emergency request.

Request information:

- Required component description.
- Part number if known.
- Manufacturer if known.
- Technical specifications.
- Required quantity.
- Breakdown description.
- Urgency.
- Maximum acceptable distance.
- Image attachment.
- Estimated downtime cost per hour.

Allow the user to describe the failed component in natural language.

Example:

"Our CNC machine has stopped because the spindle bearing has failed. We need a replacement bearing urgently."

The system should extract structured information such as:

- Component category.
- Possible part name.
- Part number if present.
- Manufacturer.
- Relevant specifications.
- Quantity.
- Missing information.

Allow the user to review and edit the extracted information before submitting the request.

### Module 4: AI-Assisted Spare-Part Identification

Use an AI API to transform natural-language descriptions into structured spare-part requirements.

Where supported, allow image-assisted identification.

The output should follow a validated schema.

Example:

{
  "part_name": "Industrial ball bearing",
  "category": "Bearing",
  "manufacturer": null,
  "part_number": null,
  "specifications": {
    "inner_diameter": null,
    "outer_diameter": null,
    "width": null
  },
  "confidence": 0.82,
  "missing_information": [
    "Manufacturer",
    "Exact dimensions"
  ]
}

The values above are illustrative, not an actual identification result.

The AI must never invent a precise part number or claim certainty without evidence.

Users must be able to correct the extracted information.

### Module 5: Intelligent Spare-Part Matching

Search the shared inventory network for suitable components.

The matching engine should use a two-stage process.

**Stage A: Compatibility filtering**

Evaluate:
- Part number.
- Manufacturer.
- Category.
- Technical specifications.
- Dimensions.
- Condition.

Separate:
- Exact matches.
- Potentially compatible alternatives.
- Unverified alternatives.
- Incompatible items.

Missing information must not be treated as proof of compatibility.

**Stage B: Ranking**

Rank eligible candidates using:

- Technical match quality.
- Geographic distance.
- Available quantity.
- Supplier confirmation.
- Estimated price.
- Urgency.
- Organization reliability when available.

Show an explanation for each result.

Example:

"High-priority candidate: matching manufacturer and part number, sufficient stock, and located nearby."

Do not use an LLM as the final technical compatibility authority.

### Module 6: Nearby Supplier Discovery

Display eligible inventory providers on an interactive map.

Use Leaflet and OpenStreetMap.

Display:

- Organization name.
- Organization type.
- Approximate distance.
- Available spare parts.
- Match classification.
- Availability status.

For the demo, seed realistic locations around Hingna MIDC.

Calculate distances using geographic coordinates.

Do not fabricate live GPS tracking or delivery ETAs.

### Module 7: Supplier Confirmation and Reservation

A factory can send an inquiry or reservation request to a potential supplier.

The supplier can:

- Accept.
- Reject.
- Suggest an alternative.
- Confirm available quantity.

After confirmation, the system creates a reservation.

Inventory must be protected against overbooking.

Use atomic stock updates and appropriate transaction or conditional-update logic.

Reservation states:

- Pending
- Accepted
- Rejected
- Reserved
- Cancelled
- Fulfilled
- Expired

### Module 8: Replacement-Backed Lending

This is a major differentiating feature.

A factory may lend a component to another factory temporarily.

The borrower agrees to replace the component within an agreed period.

The lending agreement must capture:

- Lending organization.
- Borrowing organization.
- Inventory item.
- Quantity.
- Estimated component value.
- Agreement date.
- Expected replacement date.
- Replacement commitment.
- Agreement status.

Example workflow:

1. Factory A needs an emergency bearing.
2. Factory B has an available compatible bearing.
3. Factory B offers temporary lending.
4. Factory A accepts the lending conditions.
5. Both organizations receive the agreement details.
6. The part is reserved.
7. The borrower receives the component.
8. The borrower replaces the component by the agreed deadline.
9. The lender confirms replacement.
10. The agreement is closed.

Agreement states:

- Proposed
- Accepted
- Reserved
- Dispatched
- Received
- Replacement Pending
- Replacement Confirmed
- Completed
- Disputed
- Cancelled

Do not implement legally binding digital contracts.

For the MVP, this is a digitally recorded operational agreement.

### Module 9: Explainable Lending Risk Assessment

Provide a simple rules-based risk assessment.

Possible factors:

- Organization verification.
- Replacement commitment.
- Component estimated value.
- Borrowing history, if available.
- Previous overdue agreements.
- Agreement completeness.

Show:

- Risk category.
- Contributing factors.
- Explanation.
- Suggested precautions.

Example:

"Medium risk: organization is verified, but no previous lending history is available."

Do not present a simple rules-based score as a trained machine-learning prediction.

### Module 10: Downtime-Aware Ranking

Allow the requesting factory to enter estimated downtime cost per hour.

Use this information to help prioritize available options.

Display:

- Estimated hourly downtime cost.
- Estimated time to obtain the component, if supplied by the user or provider.
- Estimated waiting cost.
- Price of the component.
- Total estimated recovery cost.

Use the simple calculation:

Estimated downtime cost = Hourly downtime cost × Estimated waiting hours.

Do not invent transportation times or recovery times.

When actual ETA is unavailable, label it unavailable rather than generating a fake number.

## 6. Primary MVP User Journey

The entire MVP should demonstrate this scenario.

### Step 1: Factory experiences breakdown

A factory user logs into Tether.

They create an emergency request describing a failed industrial bearing.

### Step 2: AI identifies the component

The user enters:

"Our CNC machine spindle bearing has failed. We need a replacement urgently."

The AI extracts structured requirements.

The user reviews and confirms them.

### Step 3: Network search

The backend searches inventory across registered organizations.

It filters and ranks candidates based on technical compatibility and availability.

### Step 4: Nearby discovery

The user sees eligible providers on a map and in a ranked list.

### Step 5: Lending option

A nearby factory offers a compatible component through replacement-backed lending.

The borrowing factory reviews the agreement and accepts it.

### Step 6: Reservation

The component is reserved.

The inventory quantity is updated safely.

### Step 7: Recovery tracking

Both organizations can view the agreement status.

The borrower marks the component as received and later confirms replacement.

The lender closes the agreement.

This workflow is the most important MVP demonstration.

## 7. Dashboard Requirements

### Factory Dashboard

Display:

- Active emergency requests.
- Available matches.
- Pending reservations.
- Active lending agreements.
- Inventory overview.
- Estimated downtime exposure.

### Supplier Dashboard

Display:

- Available inventory.
- Incoming inquiries.
- Reservation requests.
- Lending requests.
- Active agreements.
- Inventory utilization.

### Admin Dashboard

Display:

- Registered organizations.
- Verification queue.
- Total inventory items.
- Active emergency requests.
- Reservations.
- Lending agreements.

Use actual database information, not hardcoded dashboard statistics.

## 8. Data Models

Create appropriate MongoDB models.

### User
- name
- email
- passwordHash
- role
- organizationId
- createdAt

### Organization
- name
- type
- address
- location
- contact
- verificationStatus
- createdAt

### InventoryItem
- organizationId
- partName
- partNumber
- manufacturer
- category
- specifications
- condition
- quantity
- reservedQuantity
- price
- estimatedValue
- availability
- createdAt
- updatedAt

### EmergencyRequest
- requesterOrganizationId
- createdBy
- description
- image
- extractedRequirements
- confirmedRequirements
- quantity
- urgency
- maximumDistance
- hourlyDowntimeCost
- status
- createdAt

### MatchResult
- requestId
- inventoryItemId
- compatibilityType
- compatibilityFactors
- rankingScore
- distance
- explanation

### Reservation
- requestId
- inventoryItemId
- requesterOrganizationId
- supplierOrganizationId
- quantity
- reservationType
- status
- createdAt
- expiresAt

### LendingAgreement
- reservationId
- lendingOrganizationId
- borrowingOrganizationId
- inventoryItemId
- quantity
- estimatedValue
- expectedReplacementDate
- replacementCommitment
- status
- riskAssessment
- createdAt
- updatedAt

### Notification
- userId
- organizationId
- title
- message
- type
- read
- createdAt

Adapt the schema when necessary, but preserve the relationships and business rules.

## 9. Technical Architecture

### Frontend
React + Vite +  + Tailwind CSS.

### Backend
Node.js + Express + JavaScript + MongoDB.

### AI Service
Python + FastAPI + Pydantic.

### Maps
Leaflet + OpenStreetMap.

### Communication

Frontend → Express REST API → MongoDB.

Express backend → FastAPI AI service → AI provider.

The backend owns authentication, business rules, inventory updates, matching orchestration, reservations, and agreements.

The AI service handles identification and structured extraction.

## 10. MVP Implementation Priority

### P0 — Essential
- Authentication.
- Organization management.
- Inventory management.
- Emergency request creation.
- AI-assisted component identification.
- Compatibility-based matching.
- Nearby supplier discovery.
- Supplier confirmation.
- Inventory reservation.
- Replacement-backed lending.
- Agreement tracking.

### P1 — Valuable
- CSV inventory import.
- Downtime-aware ranking.
- Explainable lending risk.
- Image-assisted identification.
- Notifications.
- Admin verification.

### P2 — Future Scope
- Advanced OCR pipelines.
- Full industrial knowledge graph.
- Advanced computer vision.
- Predictive lending models.
- Monte Carlo downtime optimization.
- WhatsApp integration.
- Voice-based requests.
- Logistics integration.
- ERP integrations.
- Automated replacement procurement.

## 11. Important Business Rules

1. A supplier cannot reserve more inventory than it has available.
2. A reservation must be linked to an emergency request.
3. A lending agreement must be linked to a reservation.
4. Only authorized users can modify their organization's inventory.
5. Only authorized organizations can confirm their own supplier requests.
6. Technical compatibility must be distinguished from category similarity.
7. AI extraction must be reviewed before becoming a confirmed requirement.
8. An expired or cancelled reservation must release its reserved stock.
9. Replacement-backed lending must retain a clear agreement history.
10. Every important status transition must be recorded.
11. Seeded demo data must be distinguishable from real records.
12. Risk scores must have explainable contributing factors.

## 12. Demo Requirements

The hackathon demo should showcase:

1. Login as a factory.
2. View the factory dashboard.
3. Create an emergency breakdown request.
4. Demonstrate AI extraction.
5. Review the extracted component details.
6. Discover matching inventory.
7. View nearby suppliers on the map.
8. Select a compatible lending option.
9. Accept replacement-backed lending.
10. Reserve the component.
11. Show inventory updating.
12. Track the lending agreement.
13. Complete the replacement workflow.

Provide seeded demo accounts and a resettable dataset.

The application must be usable without manually creating all demo organizations during the presentation.

## 13. Success Criteria

The MVP is successful if it can reliably demonstrate a complete emergency breakdown-to-recovery workflow.

Prioritize:

- Correct business logic.
- Functional interfaces.
- Reliable APIs.
- Real database persistence.
- Meaningful AI integration.
- Explainable matching.
- Safe inventory reservation.
- Clear lending lifecycle.

Do not sacrifice working functionality for additional features.

## 14. Product Positioning

Tether is not merely an industrial spare-parts marketplace.

It is an emergency industrial recovery network.

Its differentiating proposition is:

**Discover unused industrial inventory nearby, coordinate emergency access, and enable temporary lending through replacement-backed commitments.**

The ultimate goal is to reduce avoidable industrial downtime through coordinated inventory visibility and inter-organizational collaboration.