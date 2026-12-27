#!/bin/bash
# Delete DLP test uploads older than 24h
find /opt/dlptest/uploads -type f -mmin +1440 -delete
