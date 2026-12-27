FROM scratch
COPY dlptest /dlptest
USER 65534:65534
EXPOSE 8080
ENTRYPOINT ["/dlptest"]
