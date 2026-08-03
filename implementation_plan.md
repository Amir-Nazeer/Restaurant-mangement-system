# Phase 4: AI Predictive Analytics

Implement custom intelligence algorithms to optimize restaurant efficiency by predicting no-shows, optimizing seating layouts, recommending staffing levels, and providing a comprehensive analytics dashboard.

## User Review Required

> [!IMPORTANT]
> 1. **No-Show Predictor Approach**: Since we do not have historical data for a new restaurant, the predictor will use a statistical scoring formula based on party size, booking lead time, historical customer profiles (visit count vs cancellations), and dynamic variables.
> 2. **Staffing Roster Logic**: Staffing recommendations will assume standard rules (e.g., 1 server per 3 occupied tables + 1 base chef/manager). Please let us know if you have specific staff ratios or shift configurations you would prefer.
> 3. **Export Reports**: Reports will be generated as standard CSV files (compatible with Microsoft Excel, Google Sheets) to ensure native compatibility without adding bulky third-party dependencies.

## Open Questions

> [!WARNING]
> * Would you like us to automatically send a mockup SMS nudge to guests whose reservations are flagged as "High" no-show risk, or is a dashboard alert with a manual "Send Nudge" button sufficient?

---

## Proposed Changes

### Backend Components

#### [NEW] [predictiveService.ts](file:///c:/Users/Win/Desktop/Restaurant%20mangement%20system/backend/src/services/predictiveService.ts)
* Create predictive intelligence functions:
  * `calculateNoShowRisk`: Analyzes booking details (party size, reservation time, booking lead time) and customer profile history (completed visits vs no-shows/cancellations) to determine risk probability (0.0 to 1.0) and score (Low, Medium, High).
  * `getPredictiveAnalytics(branchId)`:
    * Generates a 7-day occupancy forecast by scanning existing reservations and applying seasonal scaling factors.
    * Computes shift-by-shift staffing roster recommendations (Lunch and Dinner) based on predicted occupancy.
    * Flags upcoming reservations with Medium/High no-show risk.

#### [NEW] [seatingService.ts](file:///c:/Users/Win/Desktop/Restaurant%20mangement%20system/backend/src/services/seatingService.ts)
* Create intelligent seating algorithm:
  * `findOptimalTable(branchId, partySize, reservationTime)`:
    * Filters tables with sufficient capacity.
    * Ranks candidate tables by seat efficiency (minimizes empty seats; e.g. puts party of 2 on a 2-seat table instead of a 6-seat table).
    * Balances server sections by checking active occupancies across "Indoor", "Outdoor", and "Bar" zones.

#### [MODIFY] [restaurantRoutes.ts](file:///c:/Users/Win/Desktop/Restaurant%20mangement%20system/backend/src/routes/restaurantRoutes.ts)
* Integrate AI checks on bookings:
  * Run `predictiveService.calculateNoShowRisk` inside `POST /branches/:branchId/reservations` and `PATCH /reservations/:reservationId`, storing results in the reservation's `riskScore` and `noShowProbability` columns.
  * Run `seatingService.findOptimalTable` during auto-assignment inside reservation creation and modification.
* Add predictive analytics and reporting routes:
  * `GET /branches/:branchId/predictive-analytics`: Retrieves forecast data, staffing counts, and risk warnings.
  * `GET /branches/:branchId/reports/daily`: Generates and streams a CSV report containing reservations, no-show scores, table efficiency, and forecast projections.

---

### Frontend Components

#### [MODIFY] [api.ts](file:///c:/Users/Win/Desktop/Restaurant%20mangement%20system/frontend/src/utils/api.ts)
* Add API integration handlers:
  * `getPredictiveAnalytics(branchId)`: GET request helper.
  * `downloadDailyReport(branchId)`: Initiates file download for CSV report.

#### [MODIFY] [page.tsx](file:///c:/Users/Win/Desktop/Restaurant%20mangement%20system/frontend/src/app/dashboard/page.tsx)
* Update dashboard layout to support tab selection:
  * Add sub-navigation tabs: **Live Floor Plan & Seating** and **AI Predictive Analytics**.
* Implement **AI Predictive Analytics** View:
  * **Shift Occupancy Forecast (Next 7 Days)**: Custom graphical visualizer (clean SVG lines/bars) mapping expected covers.
  * **Smart Staffing Roster Recommendations**: Displays shift rosters suggesting numbers of servers, hosts, and kitchen staff needed.
  * **No-Show Alerts List**: Shows upcoming bookings with High/Medium risk, including a "Send Nudge" simulated action button.
  * **Report Downloader**: Download Daily Analytics button.

#### [MODIFY] [page.module.css](file:///c:/Users/Win/Desktop/Restaurant%20mangement%20system/frontend/src/app/dashboard/page.module.css)
* Add styles for the analytics tab layout, custom SVG forecast charts, staffing schedule cards, risk list items, and nudging action states.

---

## Verification Plan

### Automated Tests
* We will build a validation check script in `backend/src/testPredictive.ts` to execute and print output for:
  * Generating reservation data, calculating no-show risk, testing table optimization, and verifying occupancy statistics calculation.

### Manual Verification
* Run frontend and backend servers.
* Go to the restaurant dashboard on the web browser.
* Toggle the "AI Predictive Analytics" tab.
* Confirm that:
  * The 7-day occupancy forecast SVG rendering scales correctly.
  * Staffing recommendations adjust according to reservations.
  * Clicking "Send Nudge" on high-risk reservations prompts a success alert.
  * Clicking "Export Report" downloads the CSV.
