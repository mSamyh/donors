# Blood Donor Import Log

## Date: November 26, 2025

### Import Summary
- **Source:** donors.haadhaal.gov.mv (HDH Government Blood Donor Registry)
- **Total Donors Imported:** 160
- **Database Total:** 163 approved donors
- **Import Method:** Direct SQL insert with duplicate prevention

### Import Details
- **Pages Scraped:** 16 pages (10 donors per page)
- **Scraping Approach:** Paginated fetch with `?bt=all&p={1-16}`
- **Data Fields:**
  - Name
  - Blood Type
  - Contact Number (unique identifier)
  - Island/Location
  - Availability Status
  - Last Donated Date
  - Status (all marked as 'approved')

### Blood Type Distribution
- **O+**: Multiple donors
- **O-**: Multiple donors
- **A+**: Multiple donors
- **A-**: Limited donors
- **B+**: Multiple donors
- **B-**: Limited donors
- **AB+**: Multiple donors
- **AB-**: Limited donors

### Geographic Coverage
- **Primary Area:** Kulhudhuffushi (HDh.)
- **Secondary Areas:**
  - Maarandhoo (HA.)
  - Hanimaadhoo
  - Vaikaradhoo
  - Nellaidhoo
  - Nolhivaran
  - Naivaadhoo
  - And other atolls

### Technical Details
- **Duplicate Prevention:** `ON CONFLICT (contact_no) DO NOTHING`
- **Batch Size:** 50 donors per insert query
- **Total Queries:** 4 batches
- **All donors marked as:** 'approved' and 'available'

### Verification
```sql
SELECT COUNT(*) FROM donors WHERE status = 'approved';
-- Result: 163 rows
```

### Notes
- Some donors had multiple phone numbers in one field
- Some location names had variations (HDh., H.Dh, H Dh, etc.)
- All entries preserved as-is for data integrity
- Website shows "160 donors" total - all successfully imported
