FROM mcr.microsoft.com/dotnet/sdk:8.0-alpine AS build
WORKDIR /src

COPY ["PokerFreerollAlert.sln", "./"]
COPY ["src/PokerFreerollAlert.Worker/PokerFreerollAlert.Worker.csproj", "src/PokerFreerollAlert.Worker/"]
RUN dotnet restore "src/PokerFreerollAlert.Worker/PokerFreerollAlert.Worker.csproj"

COPY . .
RUN dotnet publish "src/PokerFreerollAlert.Worker/PokerFreerollAlert.Worker.csproj" \
    -c Release \
    -o /app/publish \
    --no-restore

FROM mcr.microsoft.com/dotnet/runtime:8.0-alpine AS final
WORKDIR /app

# Suporte a TimeZoneInfo (America/Sao_Paulo) e globalização no Alpine
RUN apk add --no-cache tzdata icu-libs

RUN addgroup -S poker && adduser -S poker -G poker \
    && mkdir -p /app/data \
    && chown -R poker:poker /app

USER poker
COPY --from=build /app/publish .

ENV DOTNET_EnableDiagnostics=0 \
    DOTNET_GCHeapHardLimit=0x8000000

VOLUME ["/app/data"]
ENTRYPOINT ["dotnet", "PokerFreerollAlert.Worker.dll"]
