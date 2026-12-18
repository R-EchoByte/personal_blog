-- Preserve the existing 1Panel WAF access phase before applying share policy.
local waf = package.loaded["resohub.thingsboard.waf"]
if not waf then
    waf = assert(loadfile("/usr/local/openresty/1pwaf/waf.lua"))
    package.loaded["resohub.thingsboard.waf"] = waf
end
waf()

local authorization = ngx.var.http_x_authorization or ngx.var.http_authorization or ""
local token = authorization:match("^[Bb]earer%s+(.+)$") or ngx.var.arg_token
if not token then return end
local payload = token:match("^[^.]+%.([^.]+)%.")
if not payload then return end
payload = payload:gsub("-", "+"):gsub("_", "/")
payload = payload .. string.rep("=", (4 - #payload % 4) % 4)
local decoded = ngx.decode_base64(payload)
local claims = decoded and require("cjson.safe").decode(decoded)
if type(claims) ~= "table" or claims.isPublic ~= true then return end

-- This filter only denies access. ThingsBoard still validates every signature
-- and applies its tenant/entity permissions; editing JWT claims cannot bypass it.
local uri = ngx.var.uri
local method = ngx.req.get_method()
local denied = uri:find("/credentials", 1, true) ~= nil
local read_methods = method == "GET" or method == "HEAD" or method == "OPTIONS"
local read_posts = {
    ["/api/entitiesQuery/find"] = true,
    ["/api/entitiesQuery/count"] = true,
    ["/api/auth/login"] = true,
    ["/api/auth/login/public"] = true,
    ["/api/auth/token"] = true,
    ["/api/auth/logout"] = true,
}
if not denied and (read_methods or (method == "POST" and
    (read_posts[uri] or uri:sub(1, 12) == "/api/noauth/"))) then
    return
end
ngx.status = ngx.HTTP_FORBIDDEN
ngx.header.content_type = "application/json; charset=utf-8"
ngx.say('{"status":403,"errorCode":2,"message":"Public dashboards are read-only"}')
return ngx.exit(ngx.HTTP_FORBIDDEN)
