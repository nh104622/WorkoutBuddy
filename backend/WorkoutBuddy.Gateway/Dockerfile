FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY WorkoutBuddy.Gateway.csproj ./
RUN dotnet restore WorkoutBuddy.Gateway.csproj
COPY . ./
RUN dotnet publish WorkoutBuddy.Gateway.csproj --configuration Release --no-restore --output /app/publish

FROM mcr.microsoft.com/dotnet/aspnet:10.0.16 AS runtime
LABEL org.opencontainers.image.source="https://github.com/nh104622/WorkoutBuddy"
WORKDIR /app
COPY --from=build /app/publish ./
USER $APP_UID
ENV ASPNETCORE_HTTP_PORTS=8080
EXPOSE 8080
ENTRYPOINT ["dotnet", "WorkoutBuddy.Gateway.dll"]
