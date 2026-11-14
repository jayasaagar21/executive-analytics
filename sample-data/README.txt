NORTHWIND OUTDOOR CO. — LINKED TEST DATASET
Eight exports for one fictional business, 12 months ending 12 Nov 2026 (plus hour-level detail for the last 14 days). Upload all eight at once.

01_paid_media_export.xlsx      Paid media   3,650 rows  daily x 10 campaigns (Meta, Google Ads, LinkedIn, Email, Instagram, Display)
                                            3 title rows above the header; "Impr.", "Amount spent (USD)", "Results", "Purchase value (USD)"
02_organic_social_posts.csv    Organic        409 rows  Instagram / LinkedIn / Facebook posts: type, reach, engagements, link clicks
03_website_traffic_ga4.csv     GA4          6,205 rows  daily x source / medium x campaign (UTM), landing page, sessions, key events
04_search_console_queries.csv  Search       2,920 rows  daily x 8 queries: clicks, impressions, CTR, position
05_invoices_fy26.xlsx          Invoices       103 rows  8 wholesale accounts, amounts as "$41,250.00"
06_customers_crm.csv           CRM            565 rows  the 8 wholesale accounts (spelled differently) + retail accounts
07_ga4_hourly_last_14_days.csv GA4 hourly   5,597 rows  Date + Hour; adds up exactly to the daily GA4 file
08_paid_media_hourly_last_14_days.csv  Ads  3,360 rows  Day + Hour; adds up exactly to the daily paid file

HOW THEY CONNECT
- Paid media "Campaign name" = GA4 "Session campaign" (+ day)          -> campaign journey: click -> session -> key event -> revenue
- Paid "Network" ~ GA4 "source / medium" (Meta ~ facebook / paid ...)   -> spend vs traffic by channel
- Organic "Platform" ~ GA4 "instagram / social" ...                     -> post clicks -> sessions -> key events
- Search Console "Page" (full URL) = GA4 "Landing page" (path)          -> rankings -> organic sessions
- Invoices "Customer" ~ CRM "Company" ("Harbor & Hike" = "Harbor and Hike", "Co." = "Company", "Inc.")
- All share one calendar; hourly files feed the Hour view in Explore and the weekday x hour heat map (no double counting at day level)

WHAT THE APP SHOULD FIND
Went well: Trade Buyer Webinar 4.4x ROAS; Instagram Reels engage best (~6%); organic LinkedIn visitors convert ~2x paid social.
Went wrong: organic search clicks down ~51% in the last 5 days, EXPLAINED by non-brand rankings slipping ~5.6 -> 9.4 while impressions held;
            partner-blog referral down ~40%; Display Prospecting weak ROAS and only ~12% of its clicks arrive tagged (rest "(not set)");
            platforms claim ~20% more conversions than GA4; Facebook reach per post fading.
Combined:  Glacier Gear Group (Enterprise) owes money and hasn't ordered in ~5 months; Mesa Adventure is churned in the CRM but still owes.

GOOD QUESTIONS FOR THE ASSISTANT
What went well and what went wrong? · Why did google / organic traffic drop? · Which overdue clients are also at risk?
Which campaigns have a tracking gap? · How are our organic posts doing? · How are the sources connected?

TRY IN EXPLORE (type or speak)
What happened during the week of Nov 2? · Hourly last 3 days for paid social · Organic search sessions in October
Spend by campaign last 30 days · Show the whole year monthly by channel · between Oct 1 and Oct 15 roas

ACT ON IT
Insights → Take action: see where it went wrong and who owns it, open the drafted email in Gmail/Outlook, add the meeting to
Google Calendar (or download the invite), add follow-ups. Track them under Actions. Owners and emails: Settings → Teams.
