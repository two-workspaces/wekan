# WeKan's own image, pinned to a release. The image is distroless (node, no shell), so the
# Railway wrapper is one Node script: it checks the variables, makes the volume writable for
# WeKan's user, creates the administrator on the first boot with WeKan listening on localhost
# only (so no stranger can register first and become admin), keeps self-registration closed
# unless ALLOW_SIGNUP=true, and shows a notice page instead of a crash loop when a variable is
# wrong. Boards and cards are in MongoDB; attachments and avatars are on the volume at /data.
FROM ghcr.io/wekan/wekan:v13.50

USER root
COPY railway-entrypoint.mjs /railway/railway-entrypoint.mjs
ENV WRITABLE_PATH=/data
WORKDIR /build
ENTRYPOINT ["/usr/local/bin/node", "/railway/railway-entrypoint.mjs"]
CMD ["/usr/local/bin/node", "/build/wekan-entrypoint.mjs"]
