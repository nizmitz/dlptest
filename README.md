# dlptest

Upload/download test site for Chrome Enterprise DLP (Data Controls), as deployed on the
droplet at `dlptest.nizmitz.com`: a static Go binary in a `scratch` image, uploads on disk,
`purge.sh` cron deletes them after 24 h.

All "confidential" values are public test numbers (Visa/MC test cards, SSA example SSNs).
